-- A160 (Colin, t433u): an AI on the profile list carries the plan its owner is on (picked from the registry in
-- src/lib/ai-plans.ts: 'free' = 무료, 'paid' = 유료, else the plan's name, max 30 chars) instead of a 구독 중 toggle.
--  * member_stack_items.plan; subscribed stays, derived by a trigger (plan other than free) so the legacy
--    {label, subscribed} writers (stack__set, the old 'subs' list, older clients and agents) keep working.
--  * backfill: a subscribed plan-as-label item ('Claude Ultra', 'ChatGPT Pro') becomes {Claude, Ultra}, folded into
--    the member's plain item for that AI when there is one (the stricter visibility wins); any other subscribed item = 유료.
--  * stack__set_items / profile_stack_save take plan; card__ai / profile_stack / diagnosis items return it.

alter table public.member_stack_items add column if not exists plan text;
alter table public.member_stack_items drop constraint if exists member_stack_items_plan_check;
alter table public.member_stack_items add constraint member_stack_items_plan_check check (plan is null or char_length(plan) between 1 and 30);
comment on column public.member_stack_items.plan is '0174: the AI''s plan (free | paid | a plan name); subscribed = plan is a paid one';

-- one cleaner for an incoming plan: trimmed, 무료/유료 → free/paid, max 30 chars, '' → null
create or replace function public.stack__plan(p text) returns text
language sql immutable set search_path to ''
as $$
  select case
    when nullif(btrim(coalesce(p, '')), '') is null then null
    when lower(btrim(p)) in ('free', '무료') then 'free'
    when lower(btrim(p)) in ('paid', '유료') then 'paid'
    else left(regexp_replace(btrim(p), '\s+', ' ', 'g'), 30) end;
$$;
revoke all on function public.stack__plan(text) from public, anon, authenticated;

-- subscribed follows plan; a legacy write that flips subscribed adjusts the plan (on → keep a paid plan or 유료, off → none)
create or replace function public.stack__plan_sync() returns trigger
language plpgsql set search_path to ''
as $$
begin
  if new.grp <> 'ai' then new.plan := null; return new; end if;
  if tg_op = 'UPDATE' and new.plan is not distinct from old.plan and new.subscribed is distinct from old.subscribed then
    new.plan := case when new.subscribed then coalesce(nullif(old.plan, 'free'), 'paid') when old.plan = 'free' then 'free' end;
  end if;
  if new.plan is not null then new.subscribed := new.plan <> 'free';
  elsif new.subscribed then new.plan := 'paid';
  end if;
  return new;
end $$;
revoke all on function public.stack__plan_sync() from public, anon, authenticated;
drop trigger if exists member_stack_items_plan_sync on public.member_stack_items;
create trigger member_stack_items_plan_sync before insert or update of plan, subscribed, grp on public.member_stack_items
  for each row execute function public.stack__plan_sync();

-- backfill (generated from legacyPlanLabels() in src/lib/ai-plans.ts)
do $backfill$
declare r record; tgt public.member_stack_items%rowtype; v_vis text;
begin
  for r in
    select i.*, m.ai_label, m.plan_name
      from public.member_stack_items i
      join (values
    ('ChatGPT Go', 'ChatGPT', 'Go'),
    ('ChatGPT Plus', 'ChatGPT', 'Plus'),
    ('ChatGPT Pro 100', 'ChatGPT', 'Pro 100'),
    ('ChatGPT Pro 200', 'ChatGPT', 'Pro 200'),
    ('ChatGPT Pro 500', 'ChatGPT', 'Pro 500'),
    ('ChatGPT Pro', 'ChatGPT', 'Pro'),
    ('OpenAI Go', 'ChatGPT', 'Go'),
    ('OpenAI Plus', 'ChatGPT', 'Plus'),
    ('OpenAI Pro 100', 'ChatGPT', 'Pro 100'),
    ('OpenAI Pro 200', 'ChatGPT', 'Pro 200'),
    ('OpenAI Pro 500', 'ChatGPT', 'Pro 500'),
    ('OpenAI Pro', 'ChatGPT', 'Pro'),
    ('Claude Pro', 'Claude', 'Pro'),
    ('Claude Max', 'Claude', 'Max'),
    ('Claude Ultra', 'Claude', 'Ultra'),
    ('Claude Max 5x', 'Claude', 'Max 5x'),
    ('Claude Max 20x', 'Claude', 'Max 20x'),
    ('Anthropic Pro', 'Claude', 'Pro'),
    ('Anthropic Max', 'Claude', 'Max'),
    ('Anthropic Ultra', 'Claude', 'Ultra'),
    ('Anthropic Max 5x', 'Claude', 'Max 5x'),
    ('Anthropic Max 20x', 'Claude', 'Max 20x'),
    ('Gemini Plus', 'Gemini', 'Plus'),
    ('Gemini Pro', 'Gemini', 'Pro'),
    ('Gemini Ultra 5x', 'Gemini', 'Ultra 5x'),
    ('Gemini Ultra 20x', 'Gemini', 'Ultra 20x'),
    ('Gemini Ultra', 'Gemini', 'Ultra'),
    ('Google AI Plus', 'Gemini', 'Plus'),
    ('Google AI Pro', 'Gemini', 'Pro'),
    ('Google AI Ultra 5x', 'Gemini', 'Ultra 5x'),
    ('Google AI Ultra 20x', 'Gemini', 'Ultra 20x'),
    ('Google AI Ultra', 'Gemini', 'Ultra'),
    ('Google One AI Plus', 'Gemini', 'Plus'),
    ('Google One AI Pro', 'Gemini', 'Pro'),
    ('Google One AI Ultra 5x', 'Gemini', 'Ultra 5x'),
    ('Google One AI Ultra 20x', 'Gemini', 'Ultra 20x'),
    ('Google One AI Ultra', 'Gemini', 'Ultra'),
    ('Grok Plus', 'Grok', 'Plus'),
    ('Grok Premium', 'Grok', 'Premium'),
    ('Grok Super', 'Grok', 'Super'),
    ('Grok Ultra', 'Grok', 'Ultra'),
    ('Grok SuperGrok', 'Grok', 'SuperGrok'),
    ('Grok SuperGrok Heavy', 'Grok', 'SuperGrok Heavy'),
    ('X Subscription Plus', 'Grok', 'Plus'),
    ('X Subscription Premium', 'Grok', 'Premium'),
    ('X Subscription Super', 'Grok', 'Super'),
    ('X Subscription Ultra', 'Grok', 'Ultra'),
    ('X Subscription SuperGrok', 'Grok', 'SuperGrok'),
    ('X Subscription SuperGrok Heavy', 'Grok', 'SuperGrok Heavy'),
    ('xAI Plus', 'Grok', 'Plus'),
    ('xAI Premium', 'Grok', 'Premium'),
    ('xAI Super', 'Grok', 'Super'),
    ('xAI Ultra', 'Grok', 'Ultra'),
    ('xAI SuperGrok', 'Grok', 'SuperGrok'),
    ('xAI SuperGrok Heavy', 'Grok', 'SuperGrok Heavy'),
    ('SuperGrok', 'Grok', 'SuperGrok'),
    ('SuperGrok Heavy', 'Grok', 'SuperGrok Heavy'),
    ('Cursor Plus', 'Cursor', 'Plus'),
    ('Cursor Premium', 'Cursor', 'Premium'),
    ('Cursor Super', 'Cursor', 'Super'),
    ('Cursor Ultra', 'Cursor', 'Ultra'),
    ('Cursor Pro', 'Cursor', 'Pro'),
    ('Cursor Pro+', 'Cursor', 'Pro+'),
    ('Perplexity Pro', 'Perplexity', 'Pro'),
    ('Perplexity Max', 'Perplexity', 'Max'),
    ('GitHub Copilot Pro', 'GitHub Copilot', 'Pro'),
    ('GitHub Copilot Pro+', 'GitHub Copilot', 'Pro+'),
    ('GitHub Copilot Max', 'GitHub Copilot', 'Max'),
    ('Copilot Pro', 'GitHub Copilot', 'Pro'),
    ('Copilot Pro+', 'GitHub Copilot', 'Pro+'),
    ('Copilot Max', 'GitHub Copilot', 'Max'),
    ('Midjourney Basic', 'Midjourney', 'Basic'),
    ('Midjourney Standard', 'Midjourney', 'Standard'),
    ('Midjourney Pro', 'Midjourney', 'Pro'),
    ('Midjourney Mega', 'Midjourney', 'Mega'),
    ('Devin Pro', 'Devin', 'Pro'),
    ('Devin Max', 'Devin', 'Max')
      ) as m(legacy, ai_label, plan_name) on lower(btrim(i.label)) = lower(m.legacy)
     where i.grp = 'ai' and i.subscribed and i.plan is null
     order by i.member_id, i.position
  loop
    select a.* into tgt from public.member_stack_items a
     where a.member_id = r.member_id and a.grp = 'ai' and a.id <> r.id and lower(btrim(a.label)) = lower(r.ai_label)
     order by a.position limit 1;
    if found then
      v_vis := case when array_position(array['members', 'friends', 'private'], coalesce(r.visibility, 'members'))
                       > array_position(array['members', 'friends', 'private'], coalesce(tgt.visibility, 'members'))
                    then r.visibility else tgt.visibility end;
      update public.member_stack_items set plan = r.plan_name, visibility = v_vis, entry_id = coalesce(tgt.entry_id, r.entry_id) where id = tgt.id;
      delete from public.member_stack_items where id = r.id;
    else
      update public.member_stack_items set label = r.ai_label, plan = r.plan_name where id = r.id;
    end if;
  end loop;
  update public.member_stack_items set plan = 'paid' where grp = 'ai' and subscribed and plan is null;
end $backfill$;

create or replace function public.stack__set_items(p_member uuid, p_items jsonb, p_add_only boolean default false) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare arr jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 40
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object'
                or char_length(btrim(coalesce(e ->> 'label', ''))) not between 1 and 60
                or (e ? 'subscribed' and jsonb_typeof(e -> 'subscribed') not in ('boolean', 'null'))
                or (e ? 'plan' and jsonb_typeof(e -> 'plan') not in ('string', 'null'))) then
    raise exception 'api_invalid:items' using errcode = 'P0001';
  end if;
  -- A160: 'p' = the plan (null = none; hp = the caller sent a plan key), 's' = legacy subscribed
  arr := (select coalesce(jsonb_agg(jsonb_build_object('l', btrim(e ->> 'label'), 's', coalesce((e ->> 'subscribed')::boolean, false),
              'p', public.stack__plan(e ->> 'plan'), 'hp', e ? 'plan', 'o', n) order by n), '[]'::jsonb)
            from jsonb_array_elements(p_items) with ordinality as a(e, n));
  if p_add_only then
    -- signup carry-over: keep what is there, append new names; subscribed if either side says so
    -- (a plan already set wins; a suggested one fills an empty slot)
    arr := (select coalesce(jsonb_agg(jsonb_build_object('l', l, 's', s, 'p', p, 'hp', p is not null, 'o', o) order by o), '[]'::jsonb) from (
      select (array_agg(l order by o))[1] as l, bool_or(s) as s, (array_agg(p order by o) filter (where p is not null))[1] as p, min(o) as o from (
        select i.label as l, i.subscribed as s, i.plan as p, i.position::bigint as o from public.member_stack_items i where i.member_id = p_member and i.grp = 'ai'
        union all
        select x ->> 'l', (x ->> 's')::boolean, x ->> 'p', 100000 + (x ->> 'o')::bigint from jsonb_array_elements(arr) x
      ) z group by lower(l) order by min(o) limit 40) q);
  end if;
  with old as (
    delete from public.member_stack_items where member_id = p_member and grp = 'ai'
    returning lower(label) as k, entry_id, visibility, plan
  ), wanted as (
    select distinct on (lower(x ->> 'l')) x ->> 'l' as l, (x ->> 's')::boolean as s, x ->> 'p' as p, coalesce((x ->> 'hp')::boolean, false) as hp, (x ->> 'o')::bigint as n
      from jsonb_array_elements(arr) x order by lower(x ->> 'l'), (x ->> 'o')::bigint
  )
  -- no plan key (a legacy caller): subscribed keeps a paid plan already chosen (else 유료); not subscribed keeps only 무료
  insert into public.member_stack_items (member_id, grp, label, entry_id, position, visibility, subscribed, plan)
  select p_member, 'ai', w.l, o.entry_id, (row_number() over (order by w.n)) - 1, o.visibility, w.s,
         case when w.hp then w.p
              when w.s then coalesce(nullif(o.plan, 'free'), 'paid')
              when o.plan = 'free' then 'free' end
    from wanted w
    left join lateral (select x.entry_id, x.visibility, x.plan from old x where x.k = lower(w.l) limit 1) o on true;
end $$;
revoke all on function public.stack__set_items(uuid, jsonb, boolean) from public, anon, authenticated;

create or replace function public.profile_stack_save(p jsonb) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_me uuid := public.app__me();
  g text;
  x jsonb;
  i integer;
  v_entry uuid;
  v_vis jsonb := coalesce(p -> 'vis', '{}'::jsonb);
  v_lim integer;
  v_id uuid;
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'stack_invalid' using errcode = 'P0001'; end if;
  foreach g in array array['ai', 'subs', 'skills'] loop
    v_lim := case g when 'ai' then 40 else 20 end;
    if p ? g and (jsonb_typeof(p -> g) <> 'array' or jsonb_array_length(p -> g) > v_lim) then
      raise exception 'stack_invalid:%', g using errcode = 'P0001';
    end if;
  end loop;
  foreach g in array array['ai', 'skills'] loop
    continue when not p ? g;
    delete from public.member_stack_items where member_id = v_me and grp = g;
    i := 0;
    for x in select * from jsonb_array_elements(p -> g) loop
      v_entry := null;
      if x ->> 'entryId' ~ '^[0-9a-fA-F-]{36}$' then
        select e.id into v_entry from public.toolbox_entries e where e.id = (x ->> 'entryId')::uuid;
      end if;
      if char_length(btrim(coalesce(x ->> 'label', ''))) not between 1 and 60 then
        raise exception 'stack_invalid_label' using errcode = 'P0001';
      end if;
      continue when exists (select 1 from public.member_stack_items d where d.member_id = v_me and d.grp = g and lower(d.label) = lower(btrim(x ->> 'label')));
      insert into public.member_stack_items (member_id, grp, label, entry_id, position, visibility, subscribed, plan)
      values (v_me, g, btrim(x ->> 'label'), v_entry, i,
        case when x ->> 'visibility' in ('members', 'friends', 'private') then x ->> 'visibility' end,
        g = 'ai' and coalesce(x ->> 'subscribed', '') = 'true',
        case when g = 'ai' then public.stack__plan(x ->> 'plan') end);
      i := i + 1;
    end loop;
  end loop;
  -- old shape: a separate subscription list
  if p ? 'subs' then
    if not p ? 'ai' then update public.member_stack_items set subscribed = false where member_id = v_me and grp = 'ai'; end if;
    for x in select * from jsonb_array_elements(p -> 'subs') loop
      continue when char_length(btrim(coalesce(x ->> 'label', ''))) not between 1 and 60;
      select d.id into v_id from public.member_stack_items d where d.member_id = v_me and d.grp = 'ai' and lower(d.label) = lower(btrim(x ->> 'label')) limit 1;
      if v_id is not null then
        update public.member_stack_items set subscribed = true where id = v_id;
      elsif (select count(*) from public.member_stack_items d where d.member_id = v_me and d.grp = 'ai') < 40 then
        insert into public.member_stack_items (member_id, grp, label, position, visibility, subscribed)
        values (v_me, 'ai', btrim(x ->> 'label'), (select coalesce(max(d.position) + 1, 0) from public.member_stack_items d where d.member_id = v_me and d.grp = 'ai'),
          case when x ->> 'visibility' in ('members', 'friends', 'private') then x ->> 'visibility' end, true);
      end if;
      v_id := null;
    end loop;
  end if;
  insert into public.member_stack_settings as s (member_id, ai_vis, subs_vis, skills_vis)
  values (
    v_me,
    case when v_vis ->> 'ai' in ('members', 'friends', 'private') then v_vis ->> 'ai' else 'members' end,
    'members',
    case when v_vis ->> 'skills' in ('members', 'friends', 'private') then v_vis ->> 'skills' else 'members' end)
  on conflict (member_id) do update set
    ai_vis = case when v_vis ? 'ai' then excluded.ai_vis else s.ai_vis end,
    skills_vis = case when v_vis ? 'skills' then excluded.skills_vis else s.skills_vis end,
    updated_at = now();
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.card__ai(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', i.label, 'subscribed', i.subscribed and coalesce(c.show_subs, true), 'plan', case when coalesce(c.show_subs, true) then i.plan end) order by i.position), '[]'::jsonb)
    from public.member_stack_items i
    left join public.member_stack_settings s on s.member_id = i.member_id
    left join public.profile_cards c on c.member_id = i.member_id
   where i.member_id = p_member and i.grp = 'ai'
     and coalesce(s.ai_vis, 'members') = 'members' and coalesce(i.visibility, 'members') = 'members'
     and (coalesce(c.show_ai, true) or (i.subscribed and coalesce(c.show_subs, true)));
$$;
revoke all on function public.card__ai(uuid) from public, anon, authenticated;

create or replace function public.profile_stack(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path to ''
as $function$
declare
  v_me uuid := public.app__me();
  v_owner boolean := p_member = v_me;
  s public.member_stack_settings%rowtype;
  v_out jsonb := '{}'::jsonb;
  g text;
  v_vis text;
begin
  if v_me is null then return null; end if;
  select * into s from public.member_stack_settings where member_id = p_member;
  foreach g in array array['ai', 'skills'] loop
    v_vis := coalesce(case g when 'ai' then s.ai_vis else s.skills_vis end, 'members');
    if public.profile__can_see(p_member, v_vis) then
      v_out := v_out || jsonb_build_object(g, jsonb_build_object(
        'visibility', case when v_owner then v_vis end,
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'label', i.label,
            'entry', case when e.id is not null then jsonb_build_object('id', e.id, 'slug', e.slug, 'name', e.name, 'iconUrl', e.icon_url, 'type', e.type) end,
            'visibility', case when v_owner then i.visibility end,
            'subscribed', i.subscribed,
            'plan', case when g = 'ai' then i.plan end
          ) order by i.position)
          from public.member_stack_items i
          left join public.toolbox_entries e on e.id = i.entry_id
          where i.member_id = p_member and i.grp = g
            -- per-chip lock: an item's own visibility can only narrow its group's
            and (i.visibility is null or public.profile__can_see(p_member, i.visibility))), '[]'::jsonb)));
    else
      v_out := v_out || jsonb_build_object(g, null);
    end if;
  end loop;
  v_out := v_out || jsonb_build_object('subs', null, 'agents', '[]'::jsonb);
  return v_out;
end;
$function$;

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
