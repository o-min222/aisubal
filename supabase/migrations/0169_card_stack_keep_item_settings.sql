-- A155 follow-up: profile_card_stack_set (mcp_stack_set) keeps what the member set on items that stay:
-- per-item visibility (friends / private stays hidden) and the gallery link (entry_id), matched by label
-- (case-insensitive). New labels get no link and the group's visibility, as in profile_stack_save.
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
    with old as (
      delete from public.member_stack_items where member_id = t.member_id and grp = g
      returning lower(label) as k, entry_id, visibility
    ), wanted as (
      -- case-insensitive dedupe, first occurrence wins, given order kept
      select distinct on (lower(btrim(e))) btrim(e) as l, n from jsonb_array_elements_text(arr) with ordinality as a(e, n)
       order by lower(btrim(e)), n
    )
    insert into public.member_stack_items (member_id, grp, label, entry_id, position, visibility)
    select t.member_id, g, w.l, o.entry_id, (row_number() over (order by w.n)) - 1, o.visibility
      from wanted w
      left join lateral (select x.entry_id, x.visibility from old x where x.k = lower(w.l) limit 1) o on true;
  end loop;
  return public.card__owner_json(t.member_id);
end $$;
revoke all on function public.mcp_stack_set(text, jsonb, jsonb) from public;
grant execute on function public.mcp_stack_set(text, jsonb, jsonb) to anon, authenticated;
