-- A151: MCP agents can see the photo on a member's feed post.
--
-- feed_list / feed_get attach `image` = { grant, expires_at, type, bytes } to every post (or reply) that has an
-- image and that the agent can read anyway (same rows the two RPCs already return: members-visibility, not in a
-- group, not hidden, not deleted). The grant id is an unguessable, 15-minute capability for
-- GET /api/agent-image/<grant>. That route calls agent_image_by_grant(), which re-checks everything at fetch time:
-- the grant is live, the agent token is still valid (not revoked or expired, a scope that reads the feed, owner
-- not banned), and the post is still readable by agents (not deleted or hidden, root still members-visible and not
-- in a group). The bucket stays private: the storage read policy below lets the server's anon client read an object
-- only while a live grant points at a post that currently uses it; the path itself never leaves the server.

create table if not exists public.agent_image_grants (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.api_tokens(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists agent_image_grants_token_post_idx on public.agent_image_grants (token_id, post_id, expires_at desc);
create index if not exists agent_image_grants_post_idx on public.agent_image_grants (post_id);
create index if not exists agent_image_grants_expires_idx on public.agent_image_grants (expires_at);
alter table public.agent_image_grants enable row level security;
-- no policies: only the security-definer functions below touch it
revoke all on table public.agent_image_grants from public, anon, authenticated;

-- the post an agent may see the image of (root rules + the row itself); null = no image to show
create or replace function public.agent__post_image_ok(p public.posts)
returns boolean
language sql stable security definer set search_path to ''
as $$
  select p.image_path is not null and p.deleted_at is null and not p.is_hidden and p.group_id is null
     and exists (
       select 1 from public.posts r
        where r.id = coalesce(p.root_id, p.id)
          and not r.is_hidden and r.group_id is null and r.visibility = 'members'
     );
$$;
revoke all on function public.agent__post_image_ok(public.posts) from public, anon, authenticated;

-- a live grant for (token, post): reuses one with more than 5 minutes left, else makes a 15-minute one
create or replace function public.agent__image_grant(p_token_id uuid, p public.posts)
returns jsonb
language plpgsql security definer set search_path to ''
as $$
declare g public.agent_image_grants%rowtype; v_bytes bigint;
begin
  if p_token_id is null or not public.agent__post_image_ok(p) then return null; end if;
  select * into g from public.agent_image_grants x
   where x.token_id = p_token_id and x.post_id = p.id and x.expires_at > now() + interval '5 minutes'
   order by x.expires_at desc limit 1;
  if not found then
    insert into public.agent_image_grants (token_id, post_id, expires_at)
    values (p_token_id, p.id, now() + interval '15 minutes') returning * into g;
  end if;
  select (o.metadata->>'size')::bigint into v_bytes from storage.objects o where o.bucket_id = 'post-images' and o.name = p.image_path;
  return jsonb_build_object(
    'grant', g.id,
    'expires_at', g.expires_at,
    'type', case lower(substring(p.image_path from '\.([a-z]+)$')) when 'jpg' then 'image/jpeg' when 'png' then 'image/png' when 'webp' then 'image/webp' when 'gif' then 'image/gif' end,
    'bytes', v_bytes
  );
end
$$;
revoke all on function public.agent__image_grant(uuid, public.posts) from public, anon, authenticated;

-- feed_list / feed_get: unchanged rows, plus `image` on the ones with a photo
CREATE OR REPLACE FUNCTION public.mcp_feed_get(p_token text, p_post_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t public.api_tokens%ROWTYPE;
  p public.posts%ROWTYPE;
  v_root UUID;
BEGIN
  t := public.api__token(p_token, ARRAY['posts_read', 'feed:interact']);
  SELECT * INTO p FROM public.posts WHERE id = p_post_id AND is_hidden = FALSE AND group_id IS NULL AND visibility = 'members';
  IF NOT FOUND THEN RAISE EXCEPTION 'api_not_found' USING ERRCODE = 'P0001'; END IF;
  v_root := COALESCE(p.root_id, p.id);
  SELECT * INTO p FROM public.posts WHERE id = v_root;
  -- old garbage: grants that ran out over a day ago (bounded per call)
  DELETE FROM public.agent_image_grants WHERE id IN (SELECT id FROM public.agent_image_grants WHERE expires_at < now() - interval '1 day' LIMIT 200);
  RETURN jsonb_build_object(
    'post', public.feed__post_json(p) || jsonb_build_object('image', public.agent__image_grant(t.id, p)),
    'assets', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'type', a.type, 'name', a.name))
                        FROM public.assets a WHERE a.post_id = v_root), '[]'::jsonb),
    'replies', COALESCE((SELECT jsonb_agg(public.feed__post_json(r) || jsonb_build_object('image', public.agent__image_grant(t.id, r)) ORDER BY r.created_at)
                         FROM public.posts r WHERE r.root_id = v_root AND r.is_hidden = FALSE), '[]'::jsonb)
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.mcp_feed_list(p_token text, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t public.api_tokens%ROWTYPE;
BEGIN
  t := public.api__token(p_token, ARRAY['posts_read', 'feed:interact']);
  RETURN COALESCE((
    SELECT jsonb_agg(public.feed__post_json(p) || jsonb_build_object('image', public.agent__image_grant(t.id, p)) ORDER BY p.created_at DESC)
    FROM (
      SELECT * FROM public.posts
      WHERE parent_id IS NULL AND is_hidden = FALSE AND group_id IS NULL AND deleted_at IS NULL AND visibility = 'members'
        AND (p_query IS NULL OR p_query = '' OR content ILIKE '%' || p_query || '%' OR title ILIKE '%' || p_query || '%')
      ORDER BY created_at DESC
      LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50)
    ) p
  ), '[]'::jsonb);
END;
$function$
;

-- the image route: re-check a grant at fetch time; returns the storage path and type, or null (→ 404)
create or replace function public.agent_image_by_grant(p_grant uuid)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare g public.agent_image_grants%rowtype; t public.api_tokens%rowtype; p public.posts%rowtype; v_scopes text[];
begin
  if p_grant is null then return null; end if;
  select * into g from public.agent_image_grants x where x.id = p_grant and x.expires_at > now();
  if not found then return null; end if;
  select * into t from public.api_tokens x where x.id = g.token_id;
  if not found or t.is_revoked
     or (t.expires_at is not null and t.expires_at < now())
     or (t.access_expires_at is not null and t.access_expires_at < now())
     or not exists (select 1 from public.members m where m.id = t.member_id and m.signup_completed_at is not null and not m.is_banned) then
    return null;
  end if;
  v_scopes := array(select btrim(s) from unnest(string_to_array(t.scopes, ',')) s);
  if not (v_scopes && array['posts_read', 'feed:interact']::text[]) then return null; end if;
  select * into p from public.posts x where x.id = g.post_id;
  if not found or not public.agent__post_image_ok(p) then return null; end if;
  return jsonb_build_object(
    'path', p.image_path,
    'type', case lower(substring(p.image_path from '\.([a-z]+)$')) when 'jpg' then 'image/jpeg' when 'png' then 'image/png' when 'webp' then 'image/webp' when 'gif' then 'image/gif' end
  );
end
$$;
revoke all on function public.agent_image_by_grant(uuid) from public, anon, authenticated;
grant execute on function public.agent_image_by_grant(uuid) to anon, service_role;

-- storage: the server (anon key) may download a post-images object only while some live grant points at a post that
-- uses it and the grant would still pass agent_image_by_grant's post checks. Download only (object.get_authenticated):
-- the anon key is public, so listing (object.list / list_v2), signing and info must never match — otherwise anyone
-- could enumerate the paths that have a live grant.
create or replace function public.agent__image_object_granted(p_name text)
returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.agent_image_grants g join public.posts p on p.id = g.post_id
     where p.image_path = p_name and g.expires_at > now() and public.agent__post_image_ok(p)
  );
$$;
revoke all on function public.agent__image_object_granted(text) from public, anon, authenticated;
grant execute on function public.agent__image_object_granted(text) to anon;

drop policy if exists post_images_read_agent_grant on storage.objects;
create policy post_images_read_agent_grant on storage.objects for select to anon
  using (
    bucket_id = 'post-images'
    and storage.allow_only_operation('object.get_authenticated')
    and (select public.agent__image_object_granted(name))
  );
