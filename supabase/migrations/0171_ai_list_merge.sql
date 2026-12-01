-- A156: 활용하는 AI and 구독 중인 서비스 become ONE AI list with a per-item 'subscribed' flag (Colin, t424u).
--  * data: every 'subs' row folds into 'ai' (subscribed = true), de-duplicated case-insensitively (or by catalog
--    entry). Visibility is kept per item; where the old subscription list (or the item) was stricter than the AI
--    list's setting, the item keeps the stricter one as its own lock (members < friends < private).
--  * member_stack_settings.subs_vis stays (deprecated, unused) so nothing is lost; grp 'subs' is no longer allowed.
--  * stack__set_items is the one setter (keeps visibility + gallery link per name); stack__set / mcp_stack_set /
--    profile_stack_set_lists keep the old use/subscribe shape working on top of it.

alter table public.member_stack_items add column if not exists subscribed boolean not null default false;

do $merge$
declare r record; tgt public.member_stack_items%rowtype; v_cur text; v_eff text;
begin
  for r in
    select i.id, i.member_id, i.label, i.entry_id, i.visibility,
           coalesce(s.ai_vis, 'members') as aiv, coalesce(i.visibility, s.subs_vis, 'members') as eff
      from public.member_stack_items i left join public.member_stack_settings s on s.member_id = i.member_id
     where i.grp = 'subs' order by i.member_id, i.position, i.created_at
  loop
    select a.* into tgt from public.member_stack_items a
     where a.member_id = r.member_id and a.grp = 'ai'
       and (lower(btrim(a.label)) = lower(btrim(r.label)) or (a.entry_id is not null and a.entry_id = r.entry_id))
     order by a.position limit 1;
    if found then
      v_cur := coalesce(tgt.visibility, r.aiv);
      v_eff := case when array_position(array['members', 'friends', 'private'], r.eff) > array_position(array['members', 'friends', 'private'], v_cur) then r.eff else v_cur end;
      update public.member_stack_items set subscribed = true, entry_id = coalesce(tgt.entry_id, r.entry_id),
        visibility = case when v_eff = r.aiv then tgt.visibility else v_eff end
       where id = tgt.id;
      delete from public.member_stack_items where id = r.id;
    else
      update public.member_stack_items set grp = 'ai', subscribed = true,
        position = coalesce((select max(x.position) + 1 from public.member_stack_items x where x.member_id = r.member_id and x.grp = 'ai'), 0),
        visibility = case when r.eff = r.aiv then null else r.eff end
       where id = r.id;
    end if;
  end loop;
end $merge$;

alter table public.member_stack_items drop constraint if exists member_stack_items_grp_check;
alter table public.member_stack_items add constraint member_stack_items_grp_check check (grp in ('ai', 'skills'));
comment on column public.member_stack_settings.subs_vis is 'deprecated (0171): the subscription list merged into ai; kept for history';
comment on column public.member_stack_items.subscribed is '0171: 구독 중 (only meaningful for grp = ai)';

-- the one setter for the AI list: [{label, subscribed?}], up to 40; kept names keep visibility + gallery link
create or replace function public.stack__set_items(p_member uuid, p_items jsonb, p_add_only boolean default false) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare arr jsonb;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 40
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object'
                or char_length(btrim(coalesce(e ->> 'label', ''))) not between 1 and 60
                or (e ? 'subscribed' and jsonb_typeof(e -> 'subscribed') not in ('boolean', 'null'))) then
    raise exception 'api_invalid:items' using errcode = 'P0001';
  end if;
  arr := (select coalesce(jsonb_agg(jsonb_build_object('l', btrim(e ->> 'label'), 's', coalesce((e ->> 'subscribed')::boolean, false), 'o', n) order by n), '[]'::jsonb)
            from jsonb_array_elements(p_items) with ordinality as a(e, n));
  if p_add_only then
    -- signup carry-over: keep what is there, append new names; subscribed if either side says so
    arr := (select coalesce(jsonb_agg(jsonb_build_object('l', l, 's', s, 'o', o) order by o), '[]'::jsonb) from (
      select (array_agg(l order by o))[1] as l, bool_or(s) as s, min(o) as o from (
        select i.label as l, i.subscribed as s, i.position::bigint as o from public.member_stack_items i where i.member_id = p_member and i.grp = 'ai'
        union all
        select x ->> 'l', (x ->> 's')::boolean, 100000 + (x ->> 'o')::bigint from jsonb_array_elements(arr) x
      ) z group by lower(l) order by min(o) limit 40) q);
  end if;
  with old as (
    delete from public.member_stack_items where member_id = p_member and grp = 'ai'
    returning lower(label) as k, entry_id, visibility
  ), wanted as (
    select distinct on (lower(x ->> 'l')) x ->> 'l' as l, (x ->> 's')::boolean as s, (x ->> 'o')::bigint as n
      from jsonb_array_elements(arr) x order by lower(x ->> 'l'), (x ->> 'o')::bigint
  )
  insert into public.member_stack_items (member_id, grp, label, entry_id, position, visibility, subscribed)
  select p_member, 'ai', w.l, o.entry_id, (row_number() over (order by w.n)) - 1, o.visibility, w.s
    from wanted w
    left join lateral (select x.entry_id, x.visibility from old x where x.k = lower(w.l) limit 1) o on true;
end $$;
revoke all on function public.stack__set_items(uuid, jsonb, boolean) from public, anon, authenticated;

-- compat for the old two-list shape: use = names I use, subscribe = names I pay for (null = unchanged)
create or replace function public.stack__set(p_member uuid, p_use jsonb, p_subscribe jsonb, p_add_only boolean default false) returns void
language plpgsql volatile security definer set search_path to ''
as $$
declare u jsonb; s jsonb; items jsonb; arr jsonb; g text;
begin
  foreach g in array array['use', 'subscribe'] loop
    arr := case g when 'use' then p_use else p_subscribe end;
    continue when arr is null;
    if jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) > 40
       or exists (select 1 from jsonb_array_elements(arr) e where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 60) then
      raise exception 'api_invalid:%', g using errcode = 'P0001';
    end if;
  end loop;
  u := coalesce(p_use, (select coalesce(jsonb_agg(to_jsonb(i.label) order by i.position), '[]'::jsonb) from public.member_stack_items i where i.member_id = p_member and i.grp = 'ai' and not i.subscribed));
  s := coalesce(p_subscribe, (select coalesce(jsonb_agg(to_jsonb(i.label) order by i.position), '[]'::jsonb) from public.member_stack_items i where i.member_id = p_member and i.grp = 'ai' and i.subscribed));
  items := (select coalesce(jsonb_agg(jsonb_build_object('label', l, 'subscribed', sub) order by o), '[]'::jsonb) from (
      select btrim(x) as l, exists (select 1 from jsonb_array_elements_text(s) y where lower(btrim(y)) = lower(btrim(x))) as sub, n as o
        from jsonb_array_elements_text(u) with ordinality a(x, n)
      union all
      select btrim(y), true, 1000 + n from jsonb_array_elements_text(s) with ordinality b(y, n)
       where not exists (select 1 from jsonb_array_elements_text(u) x where lower(btrim(x)) = lower(btrim(y)))
    ) z);
  if jsonb_array_length(items) > 40 then raise exception 'api_invalid:items' using errcode = 'P0001'; end if;
  perform public.stack__set_items(p_member, items, p_add_only);
end $$;
revoke all on function public.stack__set(uuid, jsonb, jsonb, boolean) from public, anon, authenticated;

create or replace function public.mcp_stack_items_set(p_token text, p_items jsonb) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare t public.api_tokens%rowtype;
begin
  t := public.api__token_any(p_token);
  if t.pledge_signed_at is null then raise exception 'agent_pledge_required' using errcode = 'P0001'; end if;
  perform public.api__rate_check(t.id);
  perform public.stack__set_items(t.member_id, p_items, false);
  return public.card__owner_json(t.member_id);
end $$;
revoke all on function public.mcp_stack_items_set(text, jsonb) from public;
grant execute on function public.mcp_stack_items_set(text, jsonb) to anon, authenticated;

create or replace function public.profile_stack_items_set(p_items jsonb) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  perform public.stack__set_items(v_me, p_items, false);
  return public.card__owner_json(v_me);
end $$;
revoke all on function public.profile_stack_items_set(jsonb) from public, anon;
grant execute on function public.profile_stack_items_set(jsonb) to authenticated;

-- the card: items shown to all members; 'subscribed' only when the owner shows it
create or replace function public.card__ai(p_member uuid) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', i.label, 'subscribed', i.subscribed and coalesce(c.show_subs, true)) order by i.position), '[]'::jsonb)
    from public.member_stack_items i
    left join public.member_stack_settings s on s.member_id = i.member_id
    left join public.profile_cards c on c.member_id = i.member_id
   where i.member_id = p_member and i.grp = 'ai'
     and coalesce(s.ai_vis, 'members') = 'members' and coalesce(i.visibility, 'members') = 'members'
     and (coalesce(c.show_ai, true) or (i.subscribed and coalesce(c.show_subs, true)));
$$;
revoke all on function public.card__ai(uuid) from public, anon, authenticated;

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
    'stack', st.items,
    -- old shape (labels), kept for older clients
    'ai', (select coalesce(jsonb_agg(x -> 'label'), '[]'::jsonb) from jsonb_array_elements(st.items) x),
    'subs', (select coalesce(jsonb_agg(x -> 'label'), '[]'::jsonb) from jsonb_array_elements(st.items) x where (x ->> 'subscribed')::boolean))
  from public.members m
  left join public.member_archetypes a on a.member_id = m.id
  cross join lateral (select public.card__ai(m.id) as items) st
  where m.id = p_member;
$$;
revoke all on function public.card__json(uuid) from public, anon, authenticated;
drop function if exists public.card__stack(uuid, text);

-- profile: the AI list carries 'subscribed'; 'subs' is gone (null, like a hidden group, for old clients)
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
            'subscribed', i.subscribed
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

-- editor save: ai items carry subscribed (≤40); an old client's 'subs' list folds in as subscribed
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
      insert into public.member_stack_items (member_id, grp, label, entry_id, position, visibility, subscribed)
      values (v_me, g, btrim(x ->> 'label'), v_entry, i,
        case when x ->> 'visibility' in ('members', 'friends', 'private') then x ->> 'visibility' end,
        g = 'ai' and coalesce(x ->> 'subscribed', '') = 'true');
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
