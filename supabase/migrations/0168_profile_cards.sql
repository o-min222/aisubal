-- A155: shareable profile card — Boris Cherny's five product-team archetypes (test result) + the AI stack.
-- Private by default: a card is readable signed-out only after the member opts in (profile_cards.is_public),
-- and only through card_public(), which returns the opted-in fields (no email, only stack items the member
-- already shows to all members). Sign-ups from a shared card go through the waitlist (invite-only stays),
-- credited to the sharer (public_waitlist.referrer_id).

create table if not exists public.member_archetypes (
  member_id uuid primary key references public.members(id) on delete cascade,
  primary_type text not null check (primary_type in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer')),
  secondary_type text check (secondary_type in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer')),
  scores jsonb not null,
  answers jsonb not null,
  source text not null default 'web' check (source in ('web', 'agent')),
  updated_at timestamptz not null default now()
);
alter table public.member_archetypes enable row level security;
revoke all on table public.member_archetypes from public, anon, authenticated;

create table if not exists public.profile_cards (
  member_id uuid primary key references public.members(id) on delete cascade,
  is_public boolean not null default false,
  show_ai boolean not null default true,
  show_subs boolean not null default true,
  agent_test boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.profile_cards enable row level security;
revoke all on table public.profile_cards from public, anon, authenticated;

alter table public.public_waitlist add column if not exists referrer_id uuid references public.members(id) on delete set null;
alter table public.public_waitlist add column if not exists archetype text;
alter table public.public_waitlist drop constraint if exists public_waitlist_archetype_check;
alter table public.public_waitlist add constraint public_waitlist_archetype_check
  check (archetype is null or archetype in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer'));

-- 'test' and 'card' are app paths now (/card/test)
create or replace function public.profile__handle_ok(p text) returns boolean
language sql immutable set search_path to ''
as $$
  SELECT p ~ '^[a-z0-9_]{3,20}$' AND p NOT IN ('admin', 'root', 'system', 'aisubal', 'support', 'help', 'null', 'undefined',
    'me', 'settings', 'moim', 'groups', 'network', 'agora', 'anon', 'feed', 'tools', 'api', 'mod', 'staff', 'official',
    'gallery', 'search', 'members', 'agents', 'invites', 'login', 'logout', 'signup', 'onboarding', 'waitlist', 'archive',
    'notifications', 'administrator', 'moderator', 'owner', 'team', 'security', 'privacy', 'terms', 'about', 'auth',
    'oauth', 'mcp', 'new', 'edit', 'anonymous', 'aisubal_official', 'official_aisubal', 'aisubal_team', 'aisubal_admin',
    'test', 'card');
$$;

-- a member's card key: handle when set, else the id
create or replace function public.card__lookup(p_key text) returns uuid
language sql stable security definer set search_path to ''
as $$
  select m.id from public.members m
   where m.signup_completed_at is not null and m.is_banned = false
     and (m.handle = lower(btrim(coalesce(p_key, '')))
          or m.id = case when btrim(p_key) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then btrim(p_key)::uuid end)
   limit 1;
$$;

-- labels the member already shows to every member (group and item), in their order
create or replace function public.card__stack(p_member uuid, p_grp text) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(i.label order by i.position), '[]'::jsonb)
    from public.member_stack_items i
    left join public.member_stack_settings s on s.member_id = i.member_id
   where i.member_id = p_member and i.grp = p_grp
     and coalesce(case p_grp when 'ai' then s.ai_vis when 'subs' then s.subs_vis end, 'members') = 'members'
     and coalesce(i.visibility, 'members') = 'members';
$$;

-- the card as anyone who may see it sees it (no email)
create or replace function public.card__json(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object(
    'memberId', m.id,
    'key', coalesce(m.handle, m.id::text),
    'handle', m.handle,
    'name', case when m.profile_completed_at is not null then m.display_name end,
    'avatarUrl', m.avatar_url,
    'archetype', case when a.member_id is not null then jsonb_build_object(
        'primary', a.primary_type, 'secondary', a.secondary_type, 'scores', a.scores, 'updatedAt', a.updated_at) end,
    'ai', case when coalesce(c.show_ai, true) then public.card__stack(m.id, 'ai') else '[]'::jsonb end,
    'subs', case when coalesce(c.show_subs, true) then public.card__stack(m.id, 'subs') else '[]'::jsonb end)
  from public.members m
  left join public.member_archetypes a on a.member_id = m.id
  left join public.profile_cards c on c.member_id = m.id
  where m.id = p_member;
$$;

create or replace function public.card__owner_json(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select public.card__json(p_member) || jsonb_build_object('settings', jsonb_build_object(
      'isPublic', coalesce(c.is_public, false), 'showAi', coalesce(c.show_ai, true),
      'showSubs', coalesce(c.show_subs, true), 'agentTest', coalesce(c.agent_test, false)),
    'referrals', (select count(*) from public.public_waitlist w where w.referrer_id = p_member))
  from (select 1) one left join public.profile_cards c on c.member_id = p_member;
$$;

-- answers: ten archetype ids. Scores are counted here; the primary must be one of the top scores.
create or replace function public.card__save_result(p_member uuid, p_answers jsonb, p_primary text, p_secondary text, p_source text)
returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare
  v_types text[] := array['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'];
  v_scores jsonb := '{}'::jsonb;
  v_max integer;
  g text;
begin
  if jsonb_typeof(p_answers) is distinct from 'array' or jsonb_array_length(p_answers) <> 10
     or exists (select 1 from jsonb_array_elements(p_answers) x where jsonb_typeof(x) <> 'string' or not (x #>> '{}') = any (v_types)) then
    raise exception 'card_invalid_answers' using errcode = 'P0001';
  end if;
  foreach g in array v_types loop
    v_scores := v_scores || jsonb_build_object(g, (select count(*) from jsonb_array_elements_text(p_answers) x where x = g));
  end loop;
  select max((v_scores ->> g2)::int) into v_max from unnest(v_types) g2;
  if not (p_primary = any (v_types)) or (v_scores ->> p_primary)::int <> v_max
     or (p_secondary is not null and (not (p_secondary = any (v_types)) or p_secondary = p_primary)) then
    raise exception 'card_invalid_result' using errcode = 'P0001';
  end if;
  insert into public.member_archetypes (member_id, primary_type, secondary_type, scores, answers, source, updated_at)
  values (p_member, p_primary, p_secondary, v_scores, p_answers, p_source, now())
  on conflict (member_id) do update set primary_type = excluded.primary_type, secondary_type = excluded.secondary_type,
    scores = excluded.scores, answers = excluded.answers, source = excluded.source, updated_at = now();
  return public.card__owner_json(p_member);
end $$;

revoke all on function public.card__lookup(text) from public, anon, authenticated;
revoke all on function public.card__stack(uuid, text) from public, anon, authenticated;
revoke all on function public.card__json(uuid) from public, anon, authenticated;
revoke all on function public.card__owner_json(uuid) from public, anon, authenticated;
revoke all on function public.card__save_result(uuid, jsonb, text, text, text) from public, anon, authenticated;

-- public read: opted-in cards only
create or replace function public.card_public(p_key text) returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v uuid := public.card__lookup(p_key);
begin
  if v is null or not exists (select 1 from public.profile_cards c where c.member_id = v and c.is_public) then return null; end if;
  return public.card__json(v);
end $$;
revoke all on function public.card_public(text) from public;
grant execute on function public.card_public(text) to anon, authenticated;

-- signed-in member: own card + settings
create or replace function public.card_me() returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
begin
  return public.card__owner_json(public.app__me());
end $$;
revoke all on function public.card_me() from public, anon;
grant execute on function public.card_me() to authenticated;

create or replace function public.card_settings_set(p_public boolean default null, p_show_ai boolean default null,
  p_show_subs boolean default null, p_agent_test boolean default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  insert into public.profile_cards as c (member_id, is_public, show_ai, show_subs, agent_test)
  values (v_me, coalesce(p_public, false), coalesce(p_show_ai, true), coalesce(p_show_subs, true), coalesce(p_agent_test, false))
  on conflict (member_id) do update set
    is_public = coalesce(p_public, c.is_public), show_ai = coalesce(p_show_ai, c.show_ai),
    show_subs = coalesce(p_show_subs, c.show_subs), agent_test = coalesce(p_agent_test, c.agent_test), updated_at = now();
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_settings_set(boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.card_settings_set(boolean, boolean, boolean, boolean) to authenticated;

create or replace function public.card_result_save(p_answers jsonb, p_primary text, p_secondary text default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
begin
  return public.card__save_result(public.app__me(), p_answers, p_primary, p_secondary, 'web');
end $$;
revoke all on function public.card_result_save(jsonb, text, text) from public, anon;
grant execute on function public.card_result_save(jsonb, text, text) to authenticated;

-- agents (MCP): read the card, set the AI stack, and take the test only when the owner turned agent_test on
create or replace function public.mcp_card_get(p_token text) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype;
begin
  t := public.api__token_any(p_token);
  perform public.api__rate_check(t.id);
  return public.card__owner_json(t.member_id);
end $$;
revoke all on function public.mcp_card_get(text) from public;
grant execute on function public.mcp_card_get(text) to anon, authenticated;

-- p_use / p_subscribe: arrays of labels; a group left null is unchanged, [] clears it. Visibility stays as set.
create or replace function public.mcp_stack_set(p_token text, p_use jsonb default null, p_subscribe jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare
  t public.api_tokens%rowtype;
  g text;
  arr jsonb;
begin
  t := public.api__token_any(p_token);
  if t.pledge_signed_at is null then raise exception 'agent_pledge_required' using errcode = 'P0001'; end if;
  perform public.api__rate_check(t.id);
  foreach g in array array['ai', 'subs'] loop
    arr := case g when 'ai' then p_use else p_subscribe end;
    continue when arr is null;
    if jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) > 20
       or exists (select 1 from jsonb_array_elements(arr) e where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 60) then
      raise exception 'api_invalid:%', case g when 'ai' then 'use' else 'subscribe' end using errcode = 'P0001';
    end if;
    delete from public.member_stack_items where member_id = t.member_id and grp = g;
    -- case-insensitive dedupe, first occurrence wins, given order kept
    insert into public.member_stack_items (member_id, grp, label, position)
    select t.member_id, g, l, (row_number() over (order by n)) - 1
      from (select distinct on (lower(btrim(e))) btrim(e) as l, n from jsonb_array_elements_text(arr) with ordinality as a(e, n)
             order by lower(btrim(e)), n) d;
  end loop;
  return public.card__owner_json(t.member_id);
end $$;
revoke all on function public.mcp_stack_set(text, jsonb, jsonb) from public;
grant execute on function public.mcp_stack_set(text, jsonb, jsonb) to anon, authenticated;

create or replace function public.mcp_card_result_save(p_token text, p_answers jsonb, p_primary text, p_secondary text default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype;
begin
  t := public.api__token_any(p_token);
  if t.pledge_signed_at is null then raise exception 'agent_pledge_required' using errcode = 'P0001'; end if;
  perform public.api__rate_check(t.id);
  if not exists (select 1 from public.profile_cards c where c.member_id = t.member_id and c.agent_test) then
    raise exception 'card_agent_test_off' using errcode = 'P0001';
  end if;
  return public.card__save_result(t.member_id, p_answers, p_primary, p_secondary, 'agent');
end $$;
revoke all on function public.mcp_card_result_save(text, jsonb, text, text) from public;
grant execute on function public.mcp_card_result_save(text, jsonb, text, text) to anon, authenticated;

-- waitlist: + who shared the card (p_ref = their card key) and the visitor's test result
drop function if exists public.waitlist_join(text, text, text, text, text, text, text);
create or replace function public.waitlist_join(p_email text, p_expectation text, p_ai_experience text, p_reason text default null,
  p_source text default null, p_locale text default null, p_client text default null, p_ref text default null, p_archetype text default null)
returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_expect text := btrim(coalesce(p_expectation, ''));
  v_exp text := btrim(coalesce(p_ai_experience, ''));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_client text := left(nullif(btrim(coalesce(p_client, '')), ''), 64);
  v_ref uuid := case when p_ref is not null and char_length(p_ref) <= 40 then public.card__lookup(p_ref) end;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'waitlist_bad_email' using errcode = 'P0001';
  end if;
  if char_length(v_expect) not between 10 and 1000 then raise exception 'waitlist_bad_expectation' using errcode = 'P0001'; end if;
  if char_length(v_exp) not between 10 and 1000 then raise exception 'waitlist_bad_ai_experience' using errcode = 'P0001'; end if;
  if v_reason is not null and char_length(v_reason) > 300 then raise exception 'waitlist_bad_reason' using errcode = 'P0001'; end if;
  -- rate limits: 5 sign-ups per client per hour, 300 per hour overall
  if v_client is not null and (select count(*) from public.public_waitlist
      where client_hash = v_client and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'waitlist_rate' using errcode = 'P0001';
  end if;
  if (select count(*) from public.public_waitlist where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'waitlist_rate' using errcode = 'P0001';
  end if;
  -- an email already on the list keeps its row (and answers); the response is the same either way
  insert into public.public_waitlist (email, expectation, ai_experience, reason, source, locale, client_hash, referrer_id, archetype)
    values (v_email, v_expect, v_exp, v_reason,
      case when p_source ~ '^[a-z0-9_-]{1,32}$' then p_source end,
      case when p_locale in ('ko', 'en') then p_locale end, v_client, v_ref,
      case when p_archetype in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer') then p_archetype end)
    on conflict (lower(email)) do nothing;
  return jsonb_build_object('ok', true, 'waiting', public.waitlist_count());
end $function$;
revoke all on function public.waitlist_join(text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.waitlist_join(text, text, text, text, text, text, text, text, text) to anon, authenticated;

create or replace function public.waitlist_admin(p_status text default 'waiting') returns jsonb
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not public.onboarding__is_admin() then raise exception 'forbidden' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'email', w.email, 'reason', w.reason,
      'expectation', w.expectation, 'ai_experience', w.ai_experience, 'source', w.source,
      'locale', w.locale, 'status', w.status, 'code', w.invite_code, 'used', ic.used_at is not null,
      'created_at', w.created_at, 'invited_at', w.invited_at, 'archetype', w.archetype,
      'referrer', case when r.id is not null then jsonb_build_object('id', r.id, 'name', r.display_name, 'handle', r.handle) end) order by w.created_at desc)
    from (select * from public.public_waitlist where p_status = 'all' or status = p_status order by created_at desc limit 200) w
    left join public.invite_codes ic on ic.code = w.invite_code
    left join public.members r on r.id = w.referrer_id), '[]'::jsonb);
end $function$;

create or replace function public.mcp_waitlist_list(p_token text, p_status text default 'waiting', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  t public.api_tokens%rowtype;
  v_status text := case when p_status in ('waiting', 'invited', 'dismissed', 'all') then p_status else 'waiting' end;
  v_lim integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_off integer := least(greatest(coalesce(p_offset, 0), 0), 10000);
begin
  t := public.tools__review_token(p_token);
  return jsonb_build_object(
    'status', v_status,
    'waitingCount', (select count(*) from public.public_waitlist where status = 'waiting'),
    'total', (select count(*) from public.public_waitlist where v_status = 'all' or status = v_status),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'email', w.email, 'status', w.status,
          'expectation', w.expectation, 'aiExperience', w.ai_experience, 'reason', w.reason,
          'source', w.source, 'locale', w.locale, 'invited', w.invite_code is not null,
          'joined', ic.used_at is not null, 'createdAt', w.created_at, 'invitedAt', w.invited_at,
          'archetype', w.archetype, 'referrer', case when r.id is not null then jsonb_build_object('id', r.id, 'name', r.display_name, 'handle', r.handle) end) order by w.created_at desc)
      from (select * from public.public_waitlist x where v_status = 'all' or x.status = v_status
             order by x.created_at desc offset v_off limit v_lim) w
      left join public.invite_codes ic on ic.code = w.invite_code
      left join public.members r on r.id = w.referrer_id), '[]'::jsonb));
end $function$;
