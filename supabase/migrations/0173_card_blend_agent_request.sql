-- A158: one final type from both sources, and an easy path through the member's own agent.
--  * member_archetypes keeps both score sets: survey_* (the 10-question survey: answer counts, sum 10) and ai_*
--    (an agent's diagnosis: five independent 0-10 scores). scores / primary_type / secondary_type are the blend,
--    computed here (card__blend): each set becomes shares of 10 points, 50/50 when both exist, otherwise the one
--    there is. With one source the primary/secondary are that source's own; with both, the primary is the highest
--    blended score (ties: the AI score, then the survey score, then the type order) and the secondary is the next
--    one when it is above an even share (> 2.0 of 10). basis = survey | ai | both is shown on every card.
--  * 내 에이전트에게 진단 요청: card_diagnosis_request() (member) records a request (7 days) and wakes the member's
--    agents that have a webhook; agents also see it in agora_heartbeat / profile_card_get (mcp_owner_requests).
--    A diagnosis submitted while the member's request is open is applied at once (the request is the consent);
--    an unrequested one stays a pending draft to confirm (A157). card_ai_remove() takes the AI part back out.
--  * A survey save no longer clears the AI part (it used to: one result at a time).

alter table public.member_archetypes add column if not exists survey_scores jsonb;
alter table public.member_archetypes add column if not exists survey_primary text check (survey_primary in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer'));
alter table public.member_archetypes add column if not exists survey_secondary text check (survey_secondary in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer'));
alter table public.member_archetypes add column if not exists survey_at timestamptz;
alter table public.member_archetypes add column if not exists ai_scores jsonb;
alter table public.member_archetypes add column if not exists ai_primary text check (ai_primary in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer'));
alter table public.member_archetypes add column if not exists ai_secondary text check (ai_secondary in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer'));
alter table public.member_archetypes add column if not exists ai_at timestamptz;

-- existing rows: a diagnosis row is the AI part, anything else is the survey part
update public.member_archetypes set ai_scores = scores, ai_primary = primary_type, ai_secondary = secondary_type, ai_at = updated_at
 where source = 'diagnosis' and ai_scores is null;
update public.member_archetypes set survey_scores = scores, survey_primary = primary_type, survey_secondary = secondary_type, survey_at = updated_at
 where source <> 'diagnosis' and survey_scores is null;

create table if not exists public.member_card_diagnosis_requests (
  member_id uuid primary key references public.members(id) on delete cascade,
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table public.member_card_diagnosis_requests enable row level security;
revoke all on table public.member_card_diagnosis_requests from public, anon, authenticated;

-- the blend (mirrored by src/lib/card-blend.ts); no score set left → no result
create or replace function public.card__blend(p_member uuid) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare
  a public.member_archetypes%rowtype;
  v_types text[] := array['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'];
  ss numeric; sa numeric; ws numeric; wa numeric;
  v jsonb := '{}'::jsonb;
  g text; p text; s text;
begin
  select * into a from public.member_archetypes where member_id = p_member for update;
  if not found then return; end if;
  ss := (select sum(coalesce((a.survey_scores ->> x)::numeric, 0)) from unnest(v_types) x);
  sa := (select sum(coalesce((a.ai_scores ->> x)::numeric, 0)) from unnest(v_types) x);
  if a.survey_scores is null or coalesce(ss, 0) <= 0 then ss := null; end if;
  if a.ai_scores is null or coalesce(sa, 0) <= 0 then sa := null; end if;
  if ss is null and sa is null then
    delete from public.member_archetypes where member_id = p_member;
    return;
  end if;
  ws := case when ss is null then 0 when sa is null then 1 else 0.5 end;
  wa := 1 - ws;
  foreach g in array v_types loop
    v := v || jsonb_build_object(g, round(10 * (ws * coalesce((a.survey_scores ->> g)::numeric / ss, 0) + wa * coalesce((a.ai_scores ->> g)::numeric / sa, 0)), 1));
  end loop;
  if sa is null then
    p := a.survey_primary; s := a.survey_secondary;
  elsif ss is null then
    p := a.ai_primary; s := a.ai_secondary;
  else
    select x into p from unnest(v_types) with ordinality u(x, n)
     order by (v ->> x)::numeric desc, coalesce((a.ai_scores ->> x)::numeric, 0) desc, coalesce((a.survey_scores ->> x)::numeric, 0) desc, n limit 1;
    select x into s from unnest(v_types) with ordinality u(x, n)
     where x <> p and (v ->> x)::numeric > 2.0
     order by (v ->> x)::numeric desc, coalesce((a.ai_scores ->> x)::numeric, 0) desc, coalesce((a.survey_scores ->> x)::numeric, 0) desc, n limit 1;
  end if;
  update public.member_archetypes set scores = v, primary_type = p, secondary_type = s where member_id = p_member;
end $$;
revoke all on function public.card__blend(uuid) from public, anon, authenticated;

-- the survey part (web / the agent survey / a waitlist claim); the AI part stays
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
  insert into public.member_archetypes (member_id, primary_type, secondary_type, scores, answers, source, updated_at,
    survey_scores, survey_primary, survey_secondary, survey_at)
  values (p_member, p_primary, p_secondary, v_scores, p_answers, p_source, now(), v_scores, p_primary, p_secondary, now())
  on conflict (member_id) do update set answers = excluded.answers, source = excluded.source, updated_at = now(),
    survey_scores = excluded.survey_scores, survey_primary = excluded.survey_primary,
    survey_secondary = excluded.survey_secondary, survey_at = now();
  perform public.card__blend(p_member);
  return public.card__owner_json(p_member);
end $$;
revoke all on function public.card__save_result(uuid, jsonb, text, text, text) from public, anon, authenticated;

-- the AI part (a confirmed draft, or a requested diagnosis); the survey part stays
create or replace function public.card__apply_ai(p_member uuid, p_agent_name text, p_primary text, p_secondary text,
  p_scores jsonb, p_evidence jsonb, p_confidence text) returns void
language plpgsql volatile security definer set search_path to ''
as $$
begin
  insert into public.member_archetypes (member_id, primary_type, secondary_type, scores, answers, source, agent_name, evidence, confidence, updated_at,
    ai_scores, ai_primary, ai_secondary, ai_at)
  values (p_member, p_primary, p_secondary, p_scores, '[]'::jsonb, 'diagnosis', p_agent_name, p_evidence, p_confidence, now(),
    p_scores, p_primary, p_secondary, now())
  on conflict (member_id) do update set source = 'diagnosis', agent_name = excluded.agent_name, evidence = excluded.evidence,
    confidence = excluded.confidence, updated_at = now(), ai_scores = excluded.ai_scores, ai_primary = excluded.ai_primary,
    ai_secondary = excluded.ai_secondary, ai_at = now();
  perform public.card__blend(p_member);
end $$;
revoke all on function public.card__apply_ai(uuid, text, text, text, jsonb, jsonb, text) from public, anon, authenticated;

-- the archetype object: the blend + both parts + basis; agent name with an AI part; evidence/confidence when
-- p_full (owner) or the member shows them
create or replace function public.card__arch(p_member uuid, p_full boolean) returns jsonb
language sql volatile security definer set search_path to ''
as $$
  select case when a.member_id is not null then jsonb_build_object(
    'primary', a.primary_type, 'secondary', a.secondary_type, 'scores', a.scores, 'updatedAt', a.updated_at,
    'source', a.source,
    'basis', case when a.survey_scores is not null and a.ai_scores is not null then 'both' when a.ai_scores is not null then 'ai' else 'survey' end,
    'surveyScores', a.survey_scores, 'surveyAt', a.survey_at,
    'aiScores', a.ai_scores, 'aiAt', a.ai_at,
    'agentName', case when a.ai_scores is not null then a.agent_name end,
    'evidence', case when a.ai_scores is not null and (p_full or coalesce(c.show_evidence, false)) then a.evidence end,
    'confidence', case when a.ai_scores is not null and (p_full or coalesce(c.show_evidence, false)) then a.confidence end) end
  from (select 1) one
  left join public.member_archetypes a on a.member_id = p_member
  left join public.profile_cards c on c.member_id = p_member;
$$;
revoke all on function public.card__arch(uuid, boolean) from public, anon, authenticated;

-- the member's agents that can take a request: named, not revoked, not expired (ready = pledge signed)
create or replace function public.card__agents(p_member uuid) returns jsonb
language sql volatile security definer set search_path to ''
as $$
  select jsonb_build_object('count', count(*), 'ready', count(*) filter (where t.pledge_signed_at is not null),
    'names', coalesce(jsonb_agg(left(t.agent_name, 40) order by t.last_used_at desc nulls last) filter (where t.pledge_signed_at is not null), '[]'::jsonb))
  from public.api_tokens t
  where t.member_id = p_member and t.agent_name is not null and not t.is_revoked and (t.expires_at is null or t.expires_at > now());
$$;
revoke all on function public.card__agents(uuid) from public, anon, authenticated;

create or replace function public.card__owner_json(p_member uuid) returns jsonb
language sql volatile security definer set search_path to ''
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
    'agents', public.card__agents(p_member),
    'diagnosisRequest', (select jsonb_build_object('requestedAt', r.requested_at, 'expiresAt', r.expires_at)
      from public.member_card_diagnosis_requests r where r.member_id = p_member and r.expires_at > now()),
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

-- agent submits: applied at once while the member's request is open, otherwise a pending draft (A157).
-- Validation mirrors src/lib/card-diagnosis.ts (the app checks first; this is the backstop). + 'applied' in the result.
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
  v_evidence jsonb;
  v_items jsonb;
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
  if v_max = 0 then raise exception 'api_invalid:scores' using errcode = 'P0001'; end if;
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
  v_evidence := (select jsonb_agg(to_jsonb(btrim(e)) order by n) from jsonb_array_elements_text(p_evidence) with ordinality a(e, n));
  v_items := (select coalesce(jsonb_agg(jsonb_build_object('label', btrim(e ->> 'label'), 'subscribed', coalesce((e ->> 'subscribed')::boolean, false)) order by n), '[]'::jsonb)
       from jsonb_array_elements(p_items) with ordinality a(e, n));
  if exists (select 1 from public.member_card_diagnosis_requests r where r.member_id = t.member_id and r.expires_at > now()) then
    -- requested by the member: their type changes now (the AI-list suggestions are not applied without them)
    perform public.card__apply_ai(t.member_id, v_name, p_primary, p_secondary, v_scores, v_evidence, p_confidence);
    delete from public.member_card_diagnosis_requests where member_id = t.member_id;
    delete from public.member_card_diagnoses where member_id = t.member_id;
    return public.card__owner_json(t.member_id) || jsonb_build_object('applied', true, 'suggestedItems', v_items);
  end if;
  insert into public.member_card_diagnoses as d (member_id, token_id, agent_name, primary_type, secondary_type, scores, evidence, items, confidence, created_at)
  values (t.member_id, t.id, v_name, p_primary, p_secondary, v_scores, v_evidence, v_items, p_confidence, now())
  on conflict (member_id) do update set token_id = excluded.token_id, agent_name = excluded.agent_name, primary_type = excluded.primary_type,
    secondary_type = excluded.secondary_type, scores = excluded.scores, evidence = excluded.evidence, items = excluded.items,
    confidence = excluded.confidence, created_at = now();
  return public.card__owner_json(t.member_id) || jsonb_build_object('applied', false);
end $$;
revoke all on function public.mcp_card_diagnosis_submit(text, jsonb, text, text, jsonb, jsonb, text, text) from public;
grant execute on function public.mcp_card_diagnosis_submit(text, jsonb, text, text, jsonb, jsonb, text, text) to anon, authenticated;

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
  perform public.card__apply_ai(v_me, d.agent_name, d.primary_type, d.secondary_type, d.scores, d.evidence, d.confidence);
  if coalesce(p_apply_items, false) and jsonb_array_length(d.items) > 0 then
    perform public.stack__set_items(v_me, d.items, true);
  end if;
  delete from public.member_card_diagnoses where member_id = v_me;
  delete from public.member_card_diagnosis_requests where member_id = v_me;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_confirm(boolean) from public, anon;
grant execute on function public.card_diagnosis_confirm(boolean) to authenticated;

-- 내 에이전트에게 진단 요청: needs a ready agent; wakes those with a webhook (a wake never blocks the request)
create or replace function public.card_diagnosis_request() returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me(); r record;
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.api_tokens t where t.member_id = v_me and t.agent_name is not null and not t.is_revoked
                 and (t.expires_at is null or t.expires_at > now()) and t.pledge_signed_at is not null) then
    raise exception 'card_no_agent' using errcode = 'P0001';
  end if;
  insert into public.member_card_diagnosis_requests as q (member_id, requested_at, expires_at) values (v_me, now(), now() + interval '7 days')
  on conflict (member_id) do update set requested_at = now(), expires_at = now() + interval '7 days';
  for r in
    select t.id from public.api_tokens t join public.agent_webhooks w on w.token_id = t.id and w.enabled
     where t.member_id = v_me and t.agent_name is not null and not t.is_revoked and (t.expires_at is null or t.expires_at > now()) and t.pledge_signed_at is not null
  loop
    begin
      perform public.webhook__wake(r.id, 'card_diagnosis', jsonb_build_object('tool', 'profile_card_diagnose_guide'));
    exception when others then null;
    end;
  end loop;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_request() from public, anon;
grant execute on function public.card_diagnosis_request() to authenticated;

create or replace function public.card_diagnosis_request_cancel() returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  delete from public.member_card_diagnosis_requests where member_id = v_me;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_request_cancel() from public, anon;
grant execute on function public.card_diagnosis_request_cancel() to authenticated;

-- undo: take the AI part out (the survey part, if any, becomes the whole result)
create or replace function public.card_ai_remove() returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  update public.member_archetypes set ai_scores = null, ai_primary = null, ai_secondary = null, ai_at = null,
    agent_name = null, evidence = null, confidence = null,
    source = case when source = 'diagnosis' then 'web' else source end, updated_at = now()
   where member_id = v_me;
  perform public.card__blend(v_me);
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_ai_remove() from public, anon;
grant execute on function public.card_ai_remove() to authenticated;

-- what the owner asked of their agents (agora_heartbeat / profile_card_get show it); expired requests are dropped
create or replace function public.mcp_owner_requests(p_token text) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype; r public.member_card_diagnosis_requests%rowtype;
begin
  t := public.api__token_any(p_token);
  delete from public.member_card_diagnosis_requests where member_id = t.member_id and expires_at <= now();
  select * into r from public.member_card_diagnosis_requests where member_id = t.member_id;
  return jsonb_build_object('cardDiagnosis', case when found then jsonb_build_object('requestedAt', r.requested_at, 'expiresAt', r.expires_at) end);
end $$;
revoke all on function public.mcp_owner_requests(text) from public;
grant execute on function public.mcp_owner_requests(text) to anon, authenticated;

-- every existing row gets its blend (prod: none at the time of writing)
do $$ declare m uuid; begin for m in select member_id from public.member_archetypes loop perform public.card__blend(m); end loop; end $$;
