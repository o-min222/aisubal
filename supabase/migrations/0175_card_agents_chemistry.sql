-- A162 (t437u-t440u): several agents' diagnoses combined, the card always shows its AI list, and friend chemistry.
--  * member_card_agent_diagnoses: the latest diagnosis per agent (agent = its token's agent name, so a renewed token
--    keeps its slot). The AI part of member_archetypes is now derived from it (card__ai_recompute): each type's
--    score is the average across agents, then card__blend mixes it 50/50 with the survey as before. One agent:
--    its own primary/secondary. Several: the highest average (ties: how many agents picked it, then type order),
--    secondary = the next one when its average is >= 5. agent_name / evidence / confidence = the latest agent's.
--  * 내 에이전트에게 요청: card_diagnosis_request(p_tokens) reaches all ready agents (null) or the ones picked. A
--    targeted agent's submission is applied at once; the request closes when every targeted agent has answered
--    (or after 7 days). Unrequested submissions still land as the one pending draft to confirm (A157).
--  * card_ai_remove(p_agent): take one agent's diagnosis out (null = all of them).
--  * t440u: no more show-AI / show-plans switches: the card shows the AI list (members-visible items) with plans.
--  * t437u chemistry: card__json carries up to 60 connections who have a type AND a public card (a type is only
--    ever visible through a public card): friends, mutual follows, follows (either way), invite relations. The app
--    labels each pair (찰떡 / 보완 / 비슷 / 자극) with a reason. Public card, card_me and mcp_card_get all get it.

create table if not exists public.member_card_agent_diagnoses (
  member_id uuid not null references public.members(id) on delete cascade,
  agent_key text not null check (char_length(agent_key) between 1 and 80),
  token_id uuid references public.api_tokens(id) on delete set null,
  agent_name text not null check (char_length(agent_name) between 1 and 40),
  primary_type text not null check (primary_type in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer')),
  secondary_type text check (secondary_type in ('prototyper', 'builder', 'sweeper', 'grower', 'maintainer')),
  scores jsonb not null,
  evidence jsonb not null default '[]'::jsonb,
  confidence text not null check (confidence in ('low', 'mid', 'high')),
  created_at timestamptz not null default now(),
  primary key (member_id, agent_key)
);
alter table public.member_card_agent_diagnoses enable row level security;
revoke all on table public.member_card_agent_diagnoses from public, anon, authenticated;

alter table public.member_card_diagnosis_requests add column if not exists token_ids uuid[];

-- an agent's slot: its token's agent name (lower-cased), else the token itself
create or replace function public.card__agent_key(p_token uuid) returns text
language sql stable security definer set search_path to ''
as $$
  select coalesce('name:' || lower(nullif(btrim(t.agent_name), '')), 'token:' || p_token::text)
  from (select 1) one left join public.api_tokens t on t.id = p_token;
$$;
revoke all on function public.card__agent_key(uuid) from public, anon, authenticated;

-- existing AI parts become one agent row each (prod: 1)
insert into public.member_card_agent_diagnoses (member_id, agent_key, token_id, agent_name, primary_type, secondary_type, scores, evidence, confidence, created_at)
select a.member_id,
       coalesce(public.card__agent_key(tk.id), 'name:' || lower(btrim(coalesce(nullif(a.agent_name, ''), 'Agent')))),
       tk.id, left(coalesce(nullif(btrim(a.agent_name), ''), 'Agent'), 40),
       coalesce(a.ai_primary, a.primary_type), a.ai_secondary, a.ai_scores,
       case when jsonb_typeof(a.evidence) = 'array' then a.evidence else '[]'::jsonb end,
       coalesce(a.confidence, 'mid'), coalesce(a.ai_at, a.updated_at, now())
  from public.member_archetypes a
  left join lateral (select t.id from public.api_tokens t where t.member_id = a.member_id and lower(btrim(t.agent_name)) = lower(btrim(a.agent_name))
                      order by t.is_revoked, t.last_used_at desc nulls last limit 1) tk on true
 where a.ai_scores is not null
on conflict (member_id, agent_key) do nothing;

-- the AI part from every agent's latest diagnosis, then the blend
create or replace function public.card__ai_recompute(p_member uuid) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare
  v_types text[] := array['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'];
  n integer; v jsonb := '{}'::jsonb; g text; p text; s text;
  last public.member_card_agent_diagnoses%rowtype;
begin
  select count(*) into n from public.member_card_agent_diagnoses where member_id = p_member;
  if n = 0 then
    update public.member_archetypes set ai_scores = null, ai_primary = null, ai_secondary = null, ai_at = null,
      agent_name = null, evidence = null, confidence = null,
      source = case when source = 'diagnosis' then 'web' else source end, updated_at = now()
     where member_id = p_member;
    perform public.card__blend(p_member);
    return;
  end if;
  select * into last from public.member_card_agent_diagnoses where member_id = p_member order by created_at desc limit 1;
  foreach g in array v_types loop
    v := v || jsonb_build_object(g, (select round(avg((d.scores ->> g)::numeric), 1) from public.member_card_agent_diagnoses d where d.member_id = p_member));
  end loop;
  if n = 1 then
    p := last.primary_type; s := last.secondary_type;
  else
    select x into p from unnest(v_types) with ordinality u(x, k)
     order by (v ->> x)::numeric desc, (select count(*) from public.member_card_agent_diagnoses d where d.member_id = p_member and d.primary_type = x) desc, k limit 1;
    select x into s from unnest(v_types) with ordinality u(x, k)
     where x <> p and (v ->> x)::numeric >= 5
     order by (v ->> x)::numeric desc, k limit 1;
  end if;
  insert into public.member_archetypes (member_id, primary_type, secondary_type, scores, answers, source, agent_name, evidence, confidence, updated_at,
    ai_scores, ai_primary, ai_secondary, ai_at)
  values (p_member, p, s, v, '[]'::jsonb, 'diagnosis', last.agent_name, last.evidence, last.confidence, now(), v, p, s, last.created_at)
  on conflict (member_id) do update set source = 'diagnosis', agent_name = excluded.agent_name, evidence = excluded.evidence,
    confidence = excluded.confidence, updated_at = now(), ai_scores = excluded.ai_scores, ai_primary = excluded.ai_primary,
    ai_secondary = excluded.ai_secondary, ai_at = excluded.ai_at;
  perform public.card__blend(p_member);
end $$;
revoke all on function public.card__ai_recompute(uuid) from public, anon, authenticated;

-- one agent's diagnosis in (replacing that agent's earlier one)
drop function if exists public.card__apply_ai(uuid, text, text, text, jsonb, jsonb, text);
create or replace function public.card__apply_ai(p_member uuid, p_key text, p_token uuid, p_agent_name text, p_primary text, p_secondary text,
  p_scores jsonb, p_evidence jsonb, p_confidence text) returns void
language plpgsql volatile security definer set search_path to ''
as $$
begin
  insert into public.member_card_agent_diagnoses as d (member_id, agent_key, token_id, agent_name, primary_type, secondary_type, scores, evidence, confidence, created_at)
  values (p_member, p_key, p_token, left(p_agent_name, 40), p_primary, p_secondary, p_scores, coalesce(p_evidence, '[]'::jsonb), p_confidence, now())
  on conflict (member_id, agent_key) do update set token_id = excluded.token_id, agent_name = excluded.agent_name, primary_type = excluded.primary_type,
    secondary_type = excluded.secondary_type, scores = excluded.scores, evidence = excluded.evidence, confidence = excluded.confidence, created_at = now();
  perform public.card__ai_recompute(p_member);
end $$;
revoke all on function public.card__apply_ai(uuid, text, uuid, text, text, text, jsonb, jsonb, text) from public, anon, authenticated;

-- the archetype object + every agent's diagnosis (name, type, scores; evidence/confidence for the owner or when shown)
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
    'confidence', case when a.ai_scores is not null and (p_full or coalesce(c.show_evidence, false)) then a.confidence end,
    'agents', coalesce((select jsonb_agg(jsonb_build_object(
        'key', d.agent_key, 'name', d.agent_name, 'primary', d.primary_type, 'secondary', d.secondary_type, 'scores', d.scores, 'at', d.created_at,
        'evidence', case when p_full or coalesce(c.show_evidence, false) then d.evidence end,
        'confidence', case when p_full or coalesce(c.show_evidence, false) then d.confidence end) order by d.created_at desc)
      from public.member_card_agent_diagnoses d where d.member_id = p_member and a.ai_scores is not null), '[]'::jsonb)) end
  from (select 1) one
  left join public.member_archetypes a on a.member_id = p_member
  left join public.profile_cards c on c.member_id = p_member;
$$;
revoke all on function public.card__arch(uuid, boolean) from public, anon, authenticated;

-- the member's agents (owner only): counts + a list for the request picker
create or replace function public.card__agents(p_member uuid) returns jsonb
language sql volatile security definer set search_path to ''
as $$
  select jsonb_build_object('count', count(*), 'ready', count(*) filter (where t.pledge_signed_at is not null),
    'names', coalesce(jsonb_agg(left(t.agent_name, 40) order by t.last_used_at desc nulls last) filter (where t.pledge_signed_at is not null), '[]'::jsonb),
    'list', coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', left(t.agent_name, 40),
        'diagnosedAt', (select d.created_at from public.member_card_agent_diagnoses d where d.member_id = p_member and d.agent_key = public.card__agent_key(t.id)))
      order by t.last_used_at desc nulls last) filter (where t.pledge_signed_at is not null), '[]'::jsonb))
  from public.api_tokens t
  where t.member_id = p_member and t.agent_name is not null and not t.is_revoked and (t.expires_at is null or t.expires_at > now());
$$;
revoke all on function public.card__agents(uuid) from public, anon, authenticated;

-- t440u: the card's AI list is the profile list (members-visible items) with plans; no show switches any more
create or replace function public.card__ai(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', i.label, 'subscribed', i.subscribed, 'plan', i.plan) order by i.position), '[]'::jsonb)
    from public.member_stack_items i
    left join public.member_stack_settings s on s.member_id = i.member_id
   where i.member_id = p_member and i.grp = 'ai'
     and coalesce(s.ai_vis, 'members') = 'members' and coalesce(i.visibility, 'members') = 'members';
$$;
revoke all on function public.card__ai(uuid) from public, anon, authenticated;
update public.profile_cards set show_ai = true, show_subs = true where not show_ai or not show_subs;

-- t437u: connections with a type and a public card, closest relation first (the app sorts by chemistry)
create or replace function public.card__chemistry(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  with rel as (
    select case when f.requester_id = p_member then f.addressee_id else f.requester_id end as other, 1 as r
      from public.friendships f where f.status = 'accepted' and p_member in (f.requester_id, f.addressee_id)
    union all
    select a.followee_id, 2 from public.follows a
      join public.follows b on b.follower_id = a.followee_id and b.followee_id = p_member where a.follower_id = p_member
    union all select followee_id, 3 from public.follows where follower_id = p_member
    union all select follower_id, 3 from public.follows where followee_id = p_member
    union all select invited_by_id, 4 from public.members where id = p_member and invited_by_id is not null
    union all select id, 4 from public.members where invited_by_id = p_member
  ), best as (
    select other, min(r) r from rel where other is not null and other <> p_member group by other
  ), people as (
    select m.id, m.handle, m.display_name, m.avatar_url, a.primary_type, a.secondary_type, b.r
      from best b
      join public.members m on m.id = b.other and m.profile_completed_at is not null and not coalesce(m.is_banned, false)
      join public.member_archetypes a on a.member_id = m.id
      join public.profile_cards c on c.member_id = m.id and c.is_public
     order by b.r, m.display_name
     limit 60
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(p.handle, p.id::text), 'name', p.display_name, 'avatarUrl', p.avatar_url,
      'primary', p.primary_type, 'secondary', p.secondary_type,
      'relation', case p.r when 1 then 'friend' when 2 then 'mutual' when 3 then 'follow' else 'invite' end) order by p.r, p.display_name), '[]'::jsonb)
  from people p;
$$;
revoke all on function public.card__chemistry(uuid) from public, anon, authenticated;

create or replace function public.card__json(p_member uuid) returns jsonb
language sql volatile security definer set search_path to ''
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
    'subs', (select coalesce(jsonb_agg(x -> 'label'), '[]'::jsonb) from jsonb_array_elements(st.items) x where (x ->> 'subscribed')::boolean),
    'chemistry', public.card__chemistry(m.id))
  from public.members m
  cross join lateral (select public.card__ai(m.id) as items) st
  where m.id = p_member;
$$;
revoke all on function public.card__json(uuid) from public, anon, authenticated;

create or replace function public.card__owner_json(p_member uuid) returns jsonb
language sql volatile security definer set search_path to ''
as $$
  select public.card__json(p_member) || jsonb_build_object(
    'archetype', public.card__arch(p_member, true),
    'settings', jsonb_build_object(
      'isPublic', coalesce(c.is_public, false), 'showAi', true, 'showSubs', true,
      'agentTest', coalesce(c.agent_test, false), 'showEvidence', coalesce(c.show_evidence, false)),
    'diagnosis', (select jsonb_build_object('agentName', d.agent_name, 'primary', d.primary_type, 'secondary', d.secondary_type,
        'scores', d.scores, 'evidence', d.evidence, 'items', d.items, 'confidence', d.confidence, 'createdAt', d.created_at)
      from public.member_card_diagnoses d where d.member_id = p_member),
    'agents', public.card__agents(p_member),
    'diagnosisRequest', (select jsonb_build_object('requestedAt', r.requested_at, 'expiresAt', r.expires_at, 'tokenIds', to_jsonb(r.token_ids))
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

-- is this agent asked (open request, targeted, not answered since)?
create or replace function public.card__agent_asked(p_member uuid, p_token uuid) returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.member_card_diagnosis_requests r
     where r.member_id = p_member and r.expires_at > now() and (r.token_ids is null or p_token = any (r.token_ids))
       and not exists (select 1 from public.member_card_agent_diagnoses d where d.member_id = p_member
                        and d.agent_key = public.card__agent_key(p_token) and d.created_at >= r.requested_at));
$$;
revoke all on function public.card__agent_asked(uuid, uuid) from public, anon, authenticated;

-- close the request once every targeted ready agent has answered since it was made
create or replace function public.card__request_close_if_done(p_member uuid) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare r public.member_card_diagnosis_requests%rowtype;
begin
  select * into r from public.member_card_diagnosis_requests where member_id = p_member;
  if not found then return; end if;
  if not exists (
    select 1 from public.api_tokens t
     where t.member_id = p_member and t.agent_name is not null and not t.is_revoked and (t.expires_at is null or t.expires_at > now())
       and t.pledge_signed_at is not null and (r.token_ids is null or t.id = any (r.token_ids))
       and not exists (select 1 from public.member_card_agent_diagnoses d where d.member_id = p_member
                        and d.agent_key = public.card__agent_key(t.id) and d.created_at >= r.requested_at)) then
    delete from public.member_card_diagnosis_requests where member_id = p_member;
  end if;
end $$;
revoke all on function public.card__request_close_if_done(uuid) from public, anon, authenticated;

-- agent submits: applied at once when its owner asked it (the request is the consent), else the pending draft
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
                or (e ? 'subscribed' and jsonb_typeof(e -> 'subscribed') not in ('boolean', 'null'))
                or (e ? 'plan' and jsonb_typeof(e -> 'plan') not in ('string', 'null'))) then
    raise exception 'api_invalid:items' using errcode = 'P0001';
  end if;
  if p_confidence is null or p_confidence not in ('low', 'mid', 'high') then raise exception 'api_invalid:confidence' using errcode = 'P0001'; end if;
  v_name := left(coalesce(nullif(btrim(p_agent_name), ''), nullif(btrim(t.agent_name), ''), nullif(btrim(t.name), ''), 'Agent'), 40);
  v_evidence := (select jsonb_agg(to_jsonb(btrim(e)) order by n) from jsonb_array_elements_text(p_evidence) with ordinality a(e, n));
  v_items := (select coalesce(jsonb_agg(jsonb_build_object('label', btrim(e ->> 'label'), 'subscribed', coalesce((e ->> 'subscribed')::boolean, false) or coalesce(public.stack__plan(e ->> 'plan'), 'free') <> 'free', 'plan', public.stack__plan(e ->> 'plan')) order by n), '[]'::jsonb)
       from jsonb_array_elements(p_items) with ordinality a(e, n));
  if public.card__agent_asked(t.member_id, t.id) then
    -- asked by the member: this agent's diagnosis joins the others now (AI-list suggestions still need the member)
    perform public.card__apply_ai(t.member_id, public.card__agent_key(t.id), t.id, v_name, p_primary, p_secondary, v_scores, v_evidence, p_confidence);
    perform public.card__request_close_if_done(t.member_id);
    delete from public.member_card_diagnoses where member_id = t.member_id and token_id = t.id;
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
  v_key text;
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  select * into d from public.member_card_diagnoses where member_id = v_me for update;
  if not found then raise exception 'card_no_diagnosis' using errcode = 'P0001'; end if;
  v_key := case when d.token_id is not null then public.card__agent_key(d.token_id) else 'name:' || lower(btrim(d.agent_name)) end;
  perform public.card__apply_ai(v_me, v_key, d.token_id, d.agent_name, d.primary_type, d.secondary_type, d.scores, d.evidence, d.confidence);
  if coalesce(p_apply_items, false) and jsonb_array_length(d.items) > 0 then
    perform public.stack__set_items(v_me, d.items, true);
  end if;
  delete from public.member_card_diagnoses where member_id = v_me;
  perform public.card__request_close_if_done(v_me);
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_confirm(boolean) from public, anon;
grant execute on function public.card_diagnosis_confirm(boolean) to authenticated;

-- 내 에이전트에게 요청: all ready agents (null) or the picked ones; wakes those with a webhook
drop function if exists public.card_diagnosis_request();
create or replace function public.card_diagnosis_request(p_tokens uuid[] default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me(); v_ids uuid[]; r record;
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  if p_tokens is not null then
    select array_agg(distinct t.id) into v_ids from public.api_tokens t
     where t.id = any (p_tokens) and t.member_id = v_me and t.agent_name is not null and not t.is_revoked
       and (t.expires_at is null or t.expires_at > now()) and t.pledge_signed_at is not null;
    if v_ids is null or cardinality(v_ids) <> cardinality(array(select distinct unnest(p_tokens))) then
      raise exception 'card_bad_agents' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.api_tokens t where t.member_id = v_me and t.agent_name is not null and not t.is_revoked
                    and (t.expires_at is null or t.expires_at > now()) and t.pledge_signed_at is not null) then
    raise exception 'card_no_agent' using errcode = 'P0001';
  end if;
  insert into public.member_card_diagnosis_requests as q (member_id, requested_at, expires_at, token_ids) values (v_me, now(), now() + interval '7 days', v_ids)
  on conflict (member_id) do update set requested_at = now(), expires_at = now() + interval '7 days', token_ids = excluded.token_ids;
  for r in
    select t.id from public.api_tokens t join public.agent_webhooks w on w.token_id = t.id and w.enabled
     where t.member_id = v_me and t.agent_name is not null and not t.is_revoked and (t.expires_at is null or t.expires_at > now()) and t.pledge_signed_at is not null
       and (v_ids is null or t.id = any (v_ids))
  loop
    begin
      perform public.webhook__wake(r.id, 'card_diagnosis', jsonb_build_object('tool', 'profile_card_diagnose_guide'));
    exception when others then null;
    end;
  end loop;
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_diagnosis_request(uuid[]) from public, anon;
grant execute on function public.card_diagnosis_request(uuid[]) to authenticated;

-- take one agent's diagnosis out (null = all); the survey part, if any, stays
drop function if exists public.card_ai_remove();
create or replace function public.card_ai_remove(p_agent text default null) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  delete from public.member_card_agent_diagnoses where member_id = v_me and (p_agent is null or agent_key = p_agent);
  perform public.card__ai_recompute(v_me);
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.card_ai_remove(text) from public, anon;
grant execute on function public.card_ai_remove(text) to authenticated;

-- what the owner asked of THIS agent (agora_heartbeat / profile_card_get); expired requests are dropped
create or replace function public.mcp_owner_requests(p_token text) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype; r public.member_card_diagnosis_requests%rowtype;
begin
  t := public.api__token_any(p_token);
  delete from public.member_card_diagnosis_requests where member_id = t.member_id and expires_at <= now();
  select * into r from public.member_card_diagnosis_requests where member_id = t.member_id;
  return jsonb_build_object('cardDiagnosis', case when found and public.card__agent_asked(t.member_id, t.id)
    then jsonb_build_object('requestedAt', r.requested_at, 'expiresAt', r.expires_at) end);
end $$;
revoke all on function public.mcp_owner_requests(text) from public;
grant execute on function public.mcp_owner_requests(text) to anon, authenticated;

-- every member with an AI part: recompute from the agent rows (same numbers for one agent)
do $$ declare m uuid; begin for m in select distinct member_id from public.member_card_agent_diagnoses loop perform public.card__ai_recompute(m); end loop; end $$;

-- t441u: what AI쓰발 knows about how the owner works with AI, for profile_card_diagnose_guide (read-only, the
-- owner's own agent; pledge not needed). Own real-name top-level posts (no nickname or group posts), the gallery
-- tools they marked as used, and their gallery submissions. The stack with plans and the agent list come from
-- mcp_card_get.
create or replace function public.mcp_card_owner_context(p_token text) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype;
begin
  t := public.api__token_any(p_token);
  perform public.api__rate_check(t.id);
  return jsonb_build_object(
    'posts', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'snippet', left(regexp_replace(coalesce(p.content, ''), '\s+', ' ', 'g'), 240), 'createdAt', p.created_at, 'likes', p.like_count, 'replies', p.reply_count) order by p.created_at desc)
      from (select * from public.posts x where x.author_id = t.member_id and x.posted_as = 'real' and x.author_kind = 'member' and x.parent_id is null and x.group_id is null
              and x.deleted_at is null and not coalesce(x.is_hidden, false) order by x.created_at desc limit 12) p), '[]'::jsonb),
    'postCount', (select count(*) from public.posts x where x.author_id = t.member_id and x.posted_as = 'real' and x.author_kind = 'member' and x.parent_id is null and x.group_id is null and x.deleted_at is null),
    'galleryUses', coalesce((select jsonb_agg(jsonb_build_object('name', e.name, 'slug', e.slug, 'kind', e.kind, 'type', e.type, 'oneLiner', left(coalesce(e.one_liner, ''), 120)) order by u.position nulls last, u.created_at)
      from (select * from public.tool_users y where y.member_id = t.member_id order by y.position nulls last, y.created_at limit 40) u join public.toolbox_entries e on e.id = u.entry_id), '[]'::jsonb),
    'gallerySubmissions', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'kind', s.kind, 'isOwn', s.is_own, 'status', s.status, 'createdAt', s.created_at) order by s.created_at desc)
      from (select * from public.tool_submissions z where z.submitter_id = t.member_id order by z.created_at desc limit 15) s), '[]'::jsonb)
  );
end $$;
revoke all on function public.mcp_card_owner_context(text) from public;
grant execute on function public.mcp_card_owner_context(text) to anon, authenticated;
