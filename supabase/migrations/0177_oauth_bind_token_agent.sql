-- t463u: the OAuth consent screen can bind a sign-in to an existing token agent, keeping its identity
-- (id, name, avatar, posts, mentions, pledge). After the grant there is one credential path: the static
-- bearer and any prepared replacement are overwritten by the OAuth access token.
-- Also: a rotated bearer's first use revokes OAuth refresh tokens (same as an explicit commit), a prepared
-- replacement is only valid for 24 hours, and owners can read per-agent activity (last tool call, refresh
-- liveness) for the 내 에이전트 status line.

-- ---------------------------------------------------------------- consent: which of my agents can this sign-in attach to
drop function if exists public.oauth_my_agents(text);
create function public.oauth_my_agents(p_client_id text)
returns table(id uuid, name text, last_used_at timestamptz, avatar_url text, brand text, kind text)
language sql stable security definer set search_path to '' as $$
  select t.id, coalesce(nullif(t.agent_name, ''), t.name), t.last_used_at, t.agent_avatar_url, t.agent_brand,
         case when t.oauth_client_id is null then 'token' else 'oauth' end
    from public.api_tokens t
    left join public.oauth_clients c on c.client_id = t.oauth_client_id
   where t.member_id = public.current_member_id()
     and not t.is_revoked
     and (t.expires_at is null or t.expires_at > now())
     and (t.oauth_client_id is null
          or t.oauth_client_id = p_client_id
          or lower(c.client_name) = (select lower(c2.client_name) from public.oauth_clients c2 where c2.client_id = p_client_id))
   order by (t.oauth_client_id = p_client_id) desc nulls last, (t.oauth_client_id is not null) desc, t.last_used_at desc nulls last
   limit 20
$$;
revoke all on function public.oauth_my_agents(text) from public, anon;
grant execute on function public.oauth_my_agents(text) to authenticated;

-- ---------------------------------------------------------------- the code may name any live agent row of the signed-in member
create or replace function public.oauth_code_create(p_code_hash text, p_client_id text, p_redirect_uri text, p_challenge text, p_scopes text[], p_agent_name text, p_token_id uuid default null, p_resource text default null)
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_me uuid := public.current_member_id(); v_c public.oauth_clients%rowtype; v_scopes text[]; v_bad text[];
begin
  if v_me is null or not public.oauth__member_ok(v_me) then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into v_c from public.oauth_clients where client_id = p_client_id;
  if not found then raise exception 'invalid_client' using errcode = '22023'; end if;
  if not (p_redirect_uri = any (v_c.redirect_uris)) then raise exception 'invalid_redirect_uri' using errcode = '22023'; end if;
  v_scopes := array(select distinct btrim(s) from unnest(coalesce(p_scopes, array[]::text[])) s where btrim(s) <> '');
  v_bad := array(select s from unnest(v_scopes) s where not (s = any (public.oauth__allowed_scopes(v_me))));
  if cardinality(v_scopes) = 0 or cardinality(v_bad) > 0 then raise exception 'invalid_scope' using errcode = '22023'; end if;
  -- own row only (token-based or OAuth), live
  if p_token_id is not null and not exists (
    select 1 from public.api_tokens t
     where t.id = p_token_id and t.member_id = v_me and not t.is_revoked
       and (t.expires_at is null or t.expires_at > now())) then
    raise exception 'token_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.oauth_codes c where c.member_id = v_me and c.created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'authorize_rate_limited' using errcode = 'P0001';
  end if;
  insert into public.oauth_codes (code_hash, client_id, member_id, redirect_uri, code_challenge, scopes, agent_name, token_id, resource, expires_at)
  values (p_code_hash, p_client_id, v_me, p_redirect_uri, p_challenge, array_to_string(v_scopes, ','), btrim(p_agent_name), p_token_id, nullif(left(p_resource, 300), ''), now() + interval '10 minutes');
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- exchange: binding converts the row to OAuth, one credential path
create or replace function public.oauth_token_exchange(p_code_hash text, p_client_id text, p_redirect_uri text, p_verifier_challenge text, p_access_hash text, p_access_prefix text, p_refresh_hash text, p_access_ttl integer, p_refresh_ttl integer)
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.oauth_codes%rowtype; v_tid uuid; v_now timestamptz := now();
begin
  if p_access_hash !~ '^[0-9a-f]{64}$' or p_refresh_hash !~ '^[0-9a-f]{64}$' or p_access_prefix !~ '^aisubal_[0-9a-f]{4}$' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into c from public.oauth_codes where code_hash = p_code_hash for update;
  if not found then return jsonb_build_object('error', 'invalid_grant'); end if;
  if c.used_at is not null then
    if c.issued_token_id is not null then perform public.oauth__kill(c.issued_token_id); end if;
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if c.expires_at < v_now or c.client_id <> p_client_id or c.redirect_uri <> p_redirect_uri or c.code_challenge <> p_verifier_challenge then
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if not public.oauth__member_ok(c.member_id) then return jsonb_build_object('error', 'invalid_grant'); end if;
  if c.token_id is not null then
    -- same member's live row only; the static bearer and any prepared replacement stop working here
    update public.api_tokens set token_hash = p_access_hash, token_prefix = p_access_prefix, scopes = c.scopes, oauth_client_id = c.client_id,
           access_expires_at = v_now + make_interval(secs => p_access_ttl), rotated_at = v_now,
           pending_token_hash = null, pending_token_prefix = null, pending_created_at = null
     where id = c.token_id and member_id = c.member_id and not is_revoked
       and (expires_at is null or expires_at > v_now)
     returning id into v_tid;
    if v_tid is null then return jsonb_build_object('error', 'invalid_grant'); end if;
    update public.oauth_refresh_tokens set revoked_at = coalesce(revoked_at, v_now) where token_id = v_tid;
  else
    insert into public.api_tokens (member_id, name, agent_name, token_hash, token_prefix, scopes, oauth_client_id, access_expires_at, show_on_profile)
    values (c.member_id, c.agent_name, c.agent_name, p_access_hash, p_access_prefix, c.scopes, c.client_id, v_now + make_interval(secs => p_access_ttl), true)
    returning id into v_tid;
  end if;
  insert into public.oauth_refresh_tokens (token_hash, token_id, client_id, expires_at) values (p_refresh_hash, v_tid, c.client_id, v_now + make_interval(secs => p_refresh_ttl));
  update public.oauth_codes set used_at = v_now, issued_token_id = v_tid where code_hash = c.code_hash;
  update public.oauth_clients set last_used_at = v_now where client_id = c.client_id;
  return jsonb_build_object('tokenId', v_tid, 'scope', replace(c.scopes, ',', ' '), 'expiresIn', p_access_ttl);
end $$;

-- ---------------------------------------------------------------- a prepared replacement is valid for 24 hours
create or replace function public.api__find_token(p_token text)
returns public.api_tokens
language plpgsql stable security definer set search_path to '' as $$
declare
  t public.api_tokens%rowtype;
  v_hash text;
begin
  if p_token is null or length(p_token) < 16 then return null; end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into t from public.api_tokens
   where not is_revoked
     and (token_hash = v_hash
          or (pending_token_hash = v_hash and pending_created_at > now() - interval '24 hours'))
   limit 1;
  if not found then return null; end if;
  if (t.expires_at is not null and t.expires_at < now())
     or (t.token_hash = v_hash and t.access_expires_at is not null and t.access_expires_at < now()) then
    return null;
  end if;
  if not exists (
    select 1 from public.members m
     where m.id = t.member_id and m.signup_completed_at is not null and not m.is_banned
  ) then
    return null;
  end if;
  return t;
end;
$$;
revoke all on function public.api__find_token(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- first use of a rotated bearer: also end OAuth refresh tokens
create or replace function public.api__touch_token(p_id uuid, p_token text, p_client text default null)
returns void
language plpgsql security definer set search_path to '' as $$
declare
  v_hash text := encode(extensions.digest(p_token, 'sha256'), 'hex');
  v_client text := nullif(left(regexp_replace(btrim(coalesce(p_client, '')), '[[:cntrl:]<>]', '', 'g'), 80), '');
  v_promote boolean;
begin
  select (pending_token_hash = v_hash and pending_created_at > now() - interval '24 hours') into v_promote
    from public.api_tokens where id = p_id and not is_revoked;
  v_promote := coalesce(v_promote, false);
  update public.api_tokens set
    last_used_at = now(),
    mcp_config_version = public.mcp_config_version(),
    last_client_info = coalesce(v_client, last_client_info),
    token_hash = case when v_promote then pending_token_hash else token_hash end,
    token_prefix = case when v_promote then pending_token_prefix else token_prefix end,
    rotated_at = case when v_promote then now() else rotated_at end,
    oauth_client_id = case when v_promote then null else oauth_client_id end,
    access_expires_at = case when v_promote then null else access_expires_at end,
    pending_token_hash = case when v_promote then null else pending_token_hash end,
    pending_token_prefix = case when v_promote then null else pending_token_prefix end,
    pending_created_at = case when v_promote then null else pending_created_at end
  where id = p_id and not is_revoked;
  if v_promote then
    update public.oauth_refresh_tokens set revoked_at = coalesce(revoked_at, now()) where token_id = p_id;
  end if;
end;
$$;
revoke all on function public.api__touch_token(uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- an expired prepared secret can no longer be committed
create or replace function public.api_token_rotate_commit(p_token uuid)
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_me uuid := public.current_member_id();
  t public.api_tokens%rowtype;
  v_admin boolean := false;
  v_at timestamptz := now();
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into t from public.api_tokens where id = p_token for update;
  if not found or t.is_revoked then raise exception 'token_not_found' using errcode = 'P0002'; end if;
  if t.pending_token_hash is null or t.pending_created_at <= v_at - interval '24 hours' then
    raise exception 'rotate_not_pending' using errcode = 'P0001';
  end if;
  select (m.is_admin and not m.is_banned) into v_admin from public.members m where m.id = v_me;
  if t.member_id <> v_me and not coalesce(v_admin, false) then raise exception 'token_not_found' using errcode = 'P0002'; end if;
  update public.api_tokens set
    token_hash = pending_token_hash,
    token_prefix = pending_token_prefix,
    rotated_at = v_at,
    last_client_info = null,
    oauth_client_id = null,
    access_expires_at = null,
    pending_token_hash = null,
    pending_token_prefix = null,
    pending_created_at = null
  where id = p_token;
  update public.oauth_refresh_tokens set revoked_at = coalesce(revoked_at, v_at) where token_id = p_token;
  return jsonb_build_object('id', p_token, 'rotated_at', v_at, 'pending', false);
end;
$$;
revoke all on function public.api_token_rotate_commit(uuid) from public, anon;
grant execute on function public.api_token_rotate_commit(uuid) to authenticated;

-- ---------------------------------------------------------------- 내 에이전트 status: last tool call and OAuth refresh liveness, own rows only
create or replace function public.my_agent_activity()
returns table(token_id uuid, last_tool_at timestamptz, refresh_alive boolean, refresh_expires_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select t.id,
         (select max(u.created_at) from public.mcp_usage u where u.token_id = t.id and u.status <> 'limited'),
         exists (select 1 from public.oauth_refresh_tokens r
                  where r.token_id = t.id and r.revoked_at is null and r.used_at is null and r.expires_at > now()),
         (select max(r.expires_at) from public.oauth_refresh_tokens r
                  where r.token_id = t.id and r.revoked_at is null and r.used_at is null)
    from public.api_tokens t
   where t.member_id = public.current_member_id() and not t.is_revoked
$$;
revoke all on function public.my_agent_activity() from public, anon;
grant execute on function public.my_agent_activity() to authenticated;
