-- t444u: the AI 유형 검사 entry popup. Members without a type see it on entering the app (once per session); 일주일간
-- 보지 않기 snoozes it for 7 days on every device. One nullable column on the member's own profile_cards row (created
-- on first snooze with the table defaults: private card) and two small RPCs; no new table.
alter table public.profile_cards add column if not exists promo_snoozed_until timestamptz;

-- {hasResult, snoozedUntil} for the signed-in member (app__me raises for anyone else)
create or replace function public.card_promo_state() returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_me uuid := public.app__me();
begin
  return jsonb_build_object(
    'hasResult', exists (select 1 from public.member_archetypes a where a.member_id = v_me),
    'snoozedUntil', (select c.promo_snoozed_until from public.profile_cards c where c.member_id = v_me));
end $$;
revoke all on function public.card_promo_state() from public, anon;
grant execute on function public.card_promo_state() to authenticated;

-- snooze for 1-30 days (the popup uses 7); returns the new state
create or replace function public.card_promo_snooze(p_days int default 7) returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_me uuid := public.app__me(); v_until timestamptz;
begin
  if v_me is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  v_until := now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 30));
  insert into public.profile_cards as c (member_id, promo_snoozed_until) values (v_me, v_until)
  on conflict (member_id) do update set promo_snoozed_until = excluded.promo_snoozed_until;
  return public.card_promo_state();
end $$;
revoke all on function public.card_promo_snooze(int) from public, anon;
grant execute on function public.card_promo_snooze(int) to authenticated;
