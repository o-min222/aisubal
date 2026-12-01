-- A155 round 3: tools interview, members-only results, per-channel share stats.
--  * profile_stack_set_lists: the member's own 활용하는 AI / 구독 중인 서비스 from the card survey (same lists as the
--    profile editor; kept names keep visibility and gallery link) — shares stack__set with mcp_stack_set.
--  * public_waitlist.quiz / ref_channel: a signed-out visitor's survey answers (types are computed server-side and
--    never returned to them) + which share channel brought them. card_claim_waitlist() turns them into the result
--    once that email is a member.
--  * card_visits: daily views per channel of a public card (aggregated, no visitor data).

alter table public.member_archetypes drop constraint if exists member_archetypes_source_check;
alter table public.member_archetypes add constraint member_archetypes_source_check check (source in ('web', 'agent', 'waitlist'));

alter table public.public_waitlist add column if not exists quiz jsonb;
alter table public.public_waitlist add column if not exists ref_channel text;
alter table public.public_waitlist drop constraint if exists public_waitlist_ref_channel_check;
alter table public.public_waitlist add constraint public_waitlist_ref_channel_check
  check (ref_channel is null or ref_channel in ('threads', 'x', 'linkedin', 'facebook', 'kakao', 'copy', 'native', 'image', 'direct'));

create table if not exists public.card_visits (
  member_id uuid not null references public.members(id) on delete cascade,
  channel text not null check (channel in ('threads', 'x', 'linkedin', 'facebook', 'kakao', 'copy', 'native', 'image', 'direct')),
  day date not null default ((now() at time zone 'Asia/Seoul')::date),
  n integer not null default 0,
  primary key (member_id, channel, day)
);
alter table public.card_visits enable row level security;
revoke all on table public.card_visits from public, anon, authenticated;

-- one setter for the two AI lists (null = unchanged, [] clears). Kept names keep visibility + gallery link.
create or replace function public.stack__set(p_member uuid, p_use jsonb, p_subscribe jsonb, p_add_only boolean default false) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare g text; arr jsonb;
begin
  foreach g in array array['ai', 'subs'] loop
    arr := case g when 'ai' then p_use else p_subscribe end;
    continue when arr is null;
    if jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) > 20
       or exists (select 1 from jsonb_array_elements(arr) e where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 60) then
      raise exception 'api_invalid:%', case g when 'ai' then 'use' else 'subscribe' end using errcode = 'P0001';
    end if;
    if p_add_only then
      -- signup carry-over: keep what is already there, append new names, case-insensitive, up to 20
      arr := (select coalesce(jsonb_agg(l order by o), '[]'::jsonb) from (
        select l, o from (
          select distinct on (lower(l)) l, o from (
            select i.label as l, i.position as o from public.member_stack_items i where i.member_id = p_member and i.grp = g
            union all
            select btrim(e), 1000 + n from jsonb_array_elements_text(arr) with ordinality as a(e, n)
          ) z order by lower(l), o
        ) d order by o limit 20) q);
    end if;
    with old as (
      delete from public.member_stack_items where member_id = p_member and grp = g
      returning lower(label) as k, entry_id, visibility
    ), wanted as (
      select distinct on (lower(btrim(e))) btrim(e) as l, n from jsonb_array_elements_text(arr) with ordinality as a(e, n)
       order by lower(btrim(e)), n
    )
    insert into public.member_stack_items (member_id, grp, label, entry_id, position, visibility)
    select p_member, g, w.l, o.entry_id, (row_number() over (order by w.n)) - 1, o.visibility
      from wanted w
      left join lateral (select x.entry_id, x.visibility from old x where x.k = lower(w.l) limit 1) o on true;
  end loop;
end $$;
revoke all on function public.stack__set(uuid, jsonb, jsonb, boolean) from public, anon, authenticated;

create or replace function public.mcp_stack_set(p_token text, p_use jsonb default null, p_subscribe jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype;
begin
  t := public.api__token_any(p_token);
  if t.pledge_signed_at is null then raise exception 'agent_pledge_required' using errcode = 'P0001'; end if;
  perform public.api__rate_check(t.id);
  perform public.stack__set(t.member_id, p_use, p_subscribe, false);
  return public.card__owner_json(t.member_id);
end $$;
revoke all on function public.mcp_stack_set(text, jsonb, jsonb) from public;
grant execute on function public.mcp_stack_set(text, jsonb, jsonb) to anon, authenticated;

create or replace function public.profile_stack_set_lists(p_use jsonb default null, p_subscribe jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  perform public.stack__set(v_me, p_use, p_subscribe, false);
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.profile_stack_set_lists(jsonb, jsonb) from public, anon;
grant execute on function public.profile_stack_set_lists(jsonb, jsonb) to authenticated;

-- owner view + per-channel visits and waitlist sign-ups (last 90 days of visits)
create or replace function public.card__owner_json(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select public.card__json(p_member) || jsonb_build_object('settings', jsonb_build_object(
      'isPublic', coalesce(c.is_public, false), 'showAi', coalesce(c.show_ai, true),
      'showSubs', coalesce(c.show_subs, true), 'agentTest', coalesce(c.agent_test, false)),
    'referrals', (select count(*) from public.public_waitlist w where w.referrer_id = p_member),
    'channels', coalesce((
      select jsonb_agg(jsonb_build_object('channel', ch, 'visits', v, 'signups', s) order by v desc, s desc, ch)
      from (
        select ch, sum(v)::int v, sum(s)::int s from (
          select cv.channel ch, cv.n v, 0 s from public.card_visits cv where cv.member_id = p_member and cv.day > (now() at time zone 'Asia/Seoul')::date - 90
          union all
          select coalesce(w.ref_channel, 'direct'), 0, 1 from public.public_waitlist w where w.referrer_id = p_member
        ) u group by ch
      ) agg), '[]'::jsonb))
  from (select 1) one left join public.profile_cards c on c.member_id = p_member;
$$;
revoke all on function public.card__owner_json(uuid) from public, anon, authenticated;

-- a view of a public card (crawlers are filtered by the app; the owner's own views are not counted)
create or replace function public.card_visit(p_key text, p_channel text default null) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare
  v uuid := public.card__lookup(p_key);
  ch text := case when p_channel in ('threads', 'x', 'linkedin', 'facebook', 'kakao', 'copy', 'native', 'image') then p_channel else 'direct' end;
begin
  if v is null or not exists (select 1 from public.profile_cards c where c.member_id = v and c.is_public) then return; end if;
  if v = public.current_member_id() then return; end if;
  insert into public.card_visits as cv (member_id, channel, n) values (v, ch, 1)
  on conflict (member_id, channel, day) do update set n = least(cv.n + 1, 1000000);
end $$;
revoke all on function public.card_visit(text, text) from public;
grant execute on function public.card_visit(text, text) to anon, authenticated;

-- after joining: the survey they took signed-out (same email on the waitlist) becomes their result and their AI lists
create or replace function public.card_claim_waitlist() returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare
  v_me uuid := public.app__me();
  q jsonb;
  v_types text[] := array['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'];
  v_scores jsonb := '{}'::jsonb;
  v_primary text; v_second text;
  g text;
begin
  if exists (select 1 from public.member_archetypes a where a.member_id = v_me) then return public.card__owner_json(v_me); end if;
  select w.quiz into q from public.members m join auth.users u on u.id = m.auth_id
    join public.public_waitlist w on lower(w.email) = lower(u.email)
   where m.id = v_me and w.quiz is not null order by w.created_at desc limit 1;
  if q is null or jsonb_typeof(q -> 'answers') <> 'array' or jsonb_array_length(q -> 'answers') <> 10 then return public.card__owner_json(v_me); end if;
  foreach g in array v_types loop
    v_scores := v_scores || jsonb_build_object(g, (select count(*) from jsonb_array_elements_text(q -> 'answers') x where x = g));
  end loop;
  -- primary: top score, ties to the later answer (same rule as the app); secondary: runner-up with 3+
  select t into v_primary from unnest(v_types) t
    order by (v_scores ->> t)::int desc, (select max(n) from jsonb_array_elements_text(q -> 'answers') with ordinality a(x, n) where x = t) desc nulls last limit 1;
  select t into v_second from unnest(v_types) t where t <> v_primary and (v_scores ->> t)::int >= 3
    order by (v_scores ->> t)::int desc, (select max(n) from jsonb_array_elements_text(q -> 'answers') with ordinality a(x, n) where x = t) desc nulls last limit 1;
  perform public.card__save_result(v_me, q -> 'answers', v_primary, v_second, 'waitlist');
  if jsonb_typeof(q -> 'use') = 'array' or jsonb_typeof(q -> 'subscribe') = 'array' then
    begin
      perform public.stack__set(v_me, case when jsonb_typeof(q -> 'use') = 'array' then q -> 'use' end,
        case when jsonb_typeof(q -> 'subscribe') = 'array' then q -> 'subscribe' end, true);
    exception when others then null; -- a bad list never blocks the result
    end;
  end if;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_claim_waitlist() from public, anon;
grant execute on function public.card_claim_waitlist() to authenticated;

-- waitlist: + share channel and the survey (answers as archetypes, computed by the app from the letters)
drop function if exists public.waitlist_join(text, text, text, text, text, text, text, text, text);
create or replace function public.waitlist_join(p_email text, p_expectation text, p_ai_experience text, p_reason text default null,
  p_source text default null, p_locale text default null, p_client text default null, p_ref text default null, p_archetype text default null,
  p_channel text default null, p_quiz jsonb default null)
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
  v_quiz jsonb := case when jsonb_typeof(p_quiz) = 'object' and pg_column_size(p_quiz) < 8000
      and jsonb_typeof(p_quiz -> 'answers') = 'array' and jsonb_array_length(p_quiz -> 'answers') = 10
      and not exists (select 1 from jsonb_array_elements_text(p_quiz -> 'answers') x where x not in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer'))
    then jsonb_build_object('answers', p_quiz -> 'answers',
      'use', case when jsonb_typeof(p_quiz -> 'use') = 'array' then p_quiz -> 'use' end,
      'subscribe', case when jsonb_typeof(p_quiz -> 'subscribe') = 'array' then p_quiz -> 'subscribe' end) end;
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
  insert into public.public_waitlist (email, expectation, ai_experience, reason, source, locale, client_hash, referrer_id, archetype, ref_channel, quiz)
    values (v_email, v_expect, v_exp, v_reason,
      case when p_source ~ '^[a-z0-9_-]{1,32}$' then p_source end,
      case when p_locale in ('ko', 'en') then p_locale end, v_client, v_ref,
      case when p_archetype in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer') then p_archetype end,
      case when v_ref is not null and p_channel in ('threads', 'x', 'linkedin', 'facebook', 'kakao', 'copy', 'native', 'image', 'direct') then p_channel end,
      v_quiz)
    on conflict (lower(email)) do nothing;
  return jsonb_build_object('ok', true, 'waiting', public.waitlist_count());
end $function$;
revoke all on function public.waitlist_join(text, text, text, text, text, text, text, text, text, text, jsonb) from public;
grant execute on function public.waitlist_join(text, text, text, text, text, text, text, text, text, text, jsonb) to anon, authenticated;
