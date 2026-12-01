-- A157: agent diagnosis. A member's own agent (MCP, member token + pledge) reads profile_card_diagnose_guide and
-- submits a diagnosis from how its owner actually uses AI: 5 scores (0-10), primary/secondary, 3-5 short
-- evidence bullets, suggested AI-list items, confidence and its name. It lands as a PENDING draft (one per member;
-- a new one replaces it) and never touches the card until the member confirms it on /me/card (확정 / 버리기).
-- Because nothing changes without the member, submitting a draft does not need the 'agent_test' switch (that
-- switch still gates profile_card_submit, which writes the survey result directly).
-- The card then shows its source (설문 / 에이전트 진단 · name); evidence is on the owner's view, and on the
-- public card only when the member turns show_evidence on.

alter table public.member_archetypes add column if not exists agent_name text;
alter table public.member_archetypes add column if not exists evidence jsonb;
alter table public.member_archetypes add column if not exists confidence text;
alter table public.member_archetypes drop constraint if exists member_archetypes_source_check;
alter table public.member_archetypes add constraint member_archetypes_source_check
  check (source in ('web', 'agent', 'waitlist', 'diagnosis'));
alter table public.member_archetypes drop constraint if exists member_archetypes_confidence_check;
alter table public.member_archetypes add constraint member_archetypes_confidence_check
  check (confidence is null or confidence in ('low', 'mid', 'high'));

alter table public.profile_cards add column if not exists show_evidence boolean not null default false;

create table if not exists public.member_card_diagnoses (
  member_id uuid primary key references public.members(id) on delete cascade,
  token_id uuid references public.api_tokens(id) on delete set null,
  agent_name text not null check (char_length(agent_name) between 1 and 40),
  primary_type text not null check (primary_type in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer')),
  secondary_type text check (secondary_type in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer')),
  scores jsonb not null,
  evidence jsonb not null,
  items jsonb not null default '[]'::jsonb,
  confidence text not null check (confidence in ('low', 'mid', 'high')),
  created_at timestamptz not null default now()
);
alter table public.member_card_diagnoses enable row level security;
revoke all on table public.member_card_diagnoses from public, anon, authenticated;

-- a survey result (web / agent survey / waitlist claim) clears any earlier diagnosis details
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
    scores = excluded.scores, answers = excluded.answers, source = excluded.source, updated_at = now(),
    agent_name = null, evidence = null, confidence = null;
  return public.card__owner_json(p_member);
end $$;
revoke all on function public.card__save_result(uuid, jsonb, text, text, text) from public, anon, authenticated;

-- the archetype object: source + agent name always; evidence/confidence when p_full (owner) or the member shows them
create or replace function public.card__arch(p_member uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select case when a.member_id is not null then jsonb_build_object(
    'primary', a.primary_type, 'secondary', a.secondary_type, 'scores', a.scores, 'updatedAt', a.updated_at,
    'source', a.source,
    'agentName', case when a.source = 'diagnosis' then a.agent_name end,
    'evidence', case when a.source = 'diagnosis' and (p_full or coalesce(c.show_evidence, false)) then a.evidence end,
    'confidence', case when a.source = 'diagnosis' and (p_full or coalesce(c.show_evidence, false)) then a.confidence end) end
  from (select 1) one
  left join public.member_archetypes a on a.member_id = p_member
  left join public.profile_cards c on c.member_id = p_member;
$$;
revoke all on function public.card__arch(uuid, boolean) from public, anon, authenticated;

create or replace function public.card__json(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object(
    'memberId', m.id,
    'key', coalesce(m.handle, m.id::text),
    'handle', m.handle,
    'name', case when m.profile_completed_at is not null then m.display_name end,
    'avatarUrl', m.avatar_url,
    'archetype', public.card__arch(m.id, false),
    'stack', st.items,
    -- old shape (labels), kept for older clients
    'ai', (select coalesce(jsonb_agg(x -> 'label'), '[]'::jsonb) from jsonb_array_elements(st.items) x),
    'subs', (select coalesce(jsonb_agg(x -> 'label'), '[]'::jsonb) from jsonb_array_elements(st.items) x where (x ->> 'subscribed')::boolean))
  from public.members m
  cross join lateral (select public.card__ai(m.id) as items) st
  where m.id = p_member;
$$;
revoke all on function public.card__json(uuid) from public, anon, authenticated;

create or replace function public.card__owner_json(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select public.card__json(p_member) || jsonb_build_object(
    'archetype', public.card__arch(p_member, true),
    'settings', jsonb_build_object(
      'isPublic', coalesce(c.is_public, false), 'showAi', coalesce(c.show_ai, true),
      'showSubs', coalesce(c.show_subs, true), 'agentTest', coalesce(c.agent_test, false),
      'showEvidence', coalesce(c.show_evidence, false)),
    'diagnosis', (select jsonb_build_object('agentName', d.agent_name, 'primary', d.primary_type, 'secondary', d.secondary_type,
        'scores', d.scores, 'evidence', d.evidence, 'items', d.items, 'confidence', d.confidence, 'createdAt', d.created_at)
      from public.member_card_diagnoses d where d.member_id = p_member),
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

-- settings: + show_evidence (the old 4-argument signature is replaced; callers use named arguments)
drop function if exists public.card_settings_set(boolean, boolean, boolean, boolean);
create or replace function public.card_settings_set(p_public boolean default null, p_show_ai boolean default null,
  p_show_subs boolean default null, p_agent_test boolean default null, p_show_evidence boolean default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  insert into public.profile_cards as c (member_id, is_public, show_ai, show_subs, agent_test, show_evidence)
  values (v_me, coalesce(p_public, false), coalesce(p_show_ai, true), coalesce(p_show_subs, true), coalesce(p_agent_test, false), coalesce(p_show_evidence, false))
  on conflict (member_id) do update set
    is_public = coalesce(p_public, c.is_public), show_ai = coalesce(p_show_ai, c.show_ai),
    show_subs = coalesce(p_show_subs, c.show_subs), agent_test = coalesce(p_agent_test, c.agent_test),
    show_evidence = coalesce(p_show_evidence, c.show_evidence), updated_at = now();
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_settings_set(boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.card_settings_set(boolean, boolean, boolean, boolean, boolean) to authenticated;

-- agent submits a draft. Validation mirrors src/lib/card-diagnosis.ts (the app checks first; this is the backstop).
create or replace function public.mcp_card_diagnosis_submit(p_token text, p_scores jsonb, p_primary text, p_secondary text,
  p_evidence jsonb, p_items jsonb, p_confidence text, p_agent_name text default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare
  t public.api_tokens%rowtype;
  v_types text[] := array['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'];
  v_scores jsonb := '{}'::jsonb;
  v_max integer;
  v_name text;
  g text;
begin
  t := public.api__token_any(p_token);
  if t.pledge_signed_at is null then raise exception 'agent_pledge_required' using errcode = 'P0001'; end if;
  perform public.api__rate_check(t.id);
  if jsonb_typeof(p_scores) is distinct from 'object' then raise exception 'api_invalid:scores' using errcode = 'P0001'; end if;
  foreach g in array v_types loop
    if jsonb_typeof(p_scores -> g) is distinct from 'number' or (p_scores ->> g)::numeric not in (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10) then
      raise exception 'api_invalid:scores' using errcode = 'P0001';
    end if;
    v_scores := v_scores || jsonb_build_object(g, (p_scores ->> g)::int);
  end loop;
  select max((v_scores ->> g2)::int) into v_max from unnest(v_types) g2;
  if not (p_primary = any (v_types)) or (v_scores ->> p_primary)::int <> v_max then raise exception 'api_invalid:primary' using errcode = 'P0001'; end if;
  if p_secondary is not null and (not (p_secondary = any (v_types)) or p_secondary = p_primary) then raise exception 'api_invalid:secondary' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_evidence) is distinct from 'array' or jsonb_array_length(p_evidence) not between 3 and 5
     or exists (select 1 from jsonb_array_elements(p_evidence) e where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 160) then
    raise exception 'api_invalid:evidence' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 40
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object'
                or char_length(btrim(coalesce(e ->> 'label', ''))) not between 1 and 60
                or (e ? 'subscribed' and jsonb_typeof(e -> 'subscribed') not in ('boolean', 'null'))) then
    raise exception 'api_invalid:items' using errcode = 'P0001';
  end if;
  if p_confidence is null or p_confidence not in ('low', 'mid', 'high') then raise exception 'api_invalid:confidence' using errcode = 'P0001'; end if;
  v_name := left(coalesce(nullif(btrim(p_agent_name), ''), nullif(btrim(t.agent_name), ''), nullif(btrim(t.name), ''), 'Agent'), 40);
  insert into public.member_card_diagnoses as d (member_id, token_id, agent_name, primary_type, secondary_type, scores, evidence, items, confidence, created_at)
  values (t.member_id, t.id, v_name, p_primary, p_secondary, v_scores,
    (select jsonb_agg(to_jsonb(btrim(e)) order by n) from jsonb_array_elements_text(p_evidence) with ordinality a(e, n)),
    (select coalesce(jsonb_agg(jsonb_build_object('label', btrim(e ->> 'label'), 'subscribed', coalesce((e ->> 'subscribed')::boolean, false)) order by n), '[]'::jsonb)
       from jsonb_array_elements(p_items) with ordinality a(e, n)),
    p_confidence, now())
  on conflict (member_id) do update set token_id = excluded.token_id, agent_name = excluded.agent_name, primary_type = excluded.primary_type,
    secondary_type = excluded.secondary_type, scores = excluded.scores, evidence = excluded.evidence, items = excluded.items,
    confidence = excluded.confidence, created_at = now();
  return public.card__owner_json(t.member_id);
end $$;
revoke all on function public.mcp_card_diagnosis_submit(text, jsonb, text, text, jsonb, jsonb, text, text) from public;
grant execute on function public.mcp_card_diagnosis_submit(text, jsonb, text, text, jsonb, jsonb, text, text) to anon, authenticated;

-- the member confirms: the draft becomes the card result; p_apply_items adds the suggested AI items (add-only:
-- nothing is removed, a suggested 'subscribed' turns the mark on). The draft is then gone.
create or replace function public.card_diagnosis_confirm(p_apply_items boolean default false) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare
  v_me uuid := public.app__me();
  d public.member_card_diagnoses%rowtype;
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  select * into d from public.member_card_diagnoses where member_id = v_me for update;
  if not found then raise exception 'card_no_diagnosis' using errcode = 'P0001'; end if;
  insert into public.member_archetypes (member_id, primary_type, secondary_type, scores, answers, source, agent_name, evidence, confidence, updated_at)
  values (v_me, d.primary_type, d.secondary_type, d.scores, '[]'::jsonb, 'diagnosis', d.agent_name, d.evidence, d.confidence, now())
  on conflict (member_id) do update set primary_type = excluded.primary_type, secondary_type = excluded.secondary_type,
    scores = excluded.scores, answers = excluded.answers, source = excluded.source, agent_name = excluded.agent_name,
    evidence = excluded.evidence, confidence = excluded.confidence, updated_at = now();
  if coalesce(p_apply_items, false) and jsonb_array_length(d.items) > 0 then
    perform public.stack__set_items(v_me, d.items, true);
  end if;
  delete from public.member_card_diagnoses where member_id = v_me;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_confirm(boolean) from public, anon;
grant execute on function public.card_diagnosis_confirm(boolean) to authenticated;

create or replace function public.card_diagnosis_discard() returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  delete from public.member_card_diagnoses where member_id = v_me;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_discard() from public, anon;
grant execute on function public.card_diagnosis_discard() to authenticated;
