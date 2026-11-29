-- A152: two required questions on the public waitlist (/join), so admins can decide whom to invite:
--   expectation   "AI쓰발에서 기대하는 것"
--   ai_experience "AI를 어떻게 써오셨나요" (tools, use cases)
-- 10–1000 characters each (after trimming). Rows from before this migration keep both null and still list fine.
-- Who can read them: nobody but admins (waitlist_admin with an admin session, mcp_waitlist_list with an admin
-- agent token that has tools:review). The applicant only writes them, through waitlist_join; the table stays
-- closed to anon / authenticated (0108).

alter table public.public_waitlist
  add column if not exists expectation text,
  add column if not exists ai_experience text;
alter table public.public_waitlist drop constraint if exists public_waitlist_expectation_len;
alter table public.public_waitlist add constraint public_waitlist_expectation_len
  check (expectation is null or char_length(expectation) between 10 and 1000);
alter table public.public_waitlist drop constraint if exists public_waitlist_ai_experience_len;
alter table public.public_waitlist add constraint public_waitlist_ai_experience_len
  check (ai_experience is null or char_length(ai_experience) between 10 and 1000);
revoke all on public.public_waitlist from public, anon, authenticated;

-- sign-up: both answers required. The old 5-argument version goes away so no caller can skip them.
drop function if exists public.waitlist_join(text, text, text, text, text);
create or replace function public.waitlist_join(p_email text, p_expectation text, p_ai_experience text,
  p_reason text default null, p_source text default null, p_locale text default null, p_client text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_expect text := btrim(coalesce(p_expectation, ''));
  v_exp text := btrim(coalesce(p_ai_experience, ''));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_client text := left(nullif(btrim(coalesce(p_client, '')), ''), 64);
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
  insert into public.public_waitlist (email, expectation, ai_experience, reason, source, locale, client_hash)
    values (v_email, v_expect, v_exp, v_reason,
      case when p_source ~ '^[a-z0-9_-]{1,32}$' then p_source end,
      case when p_locale in ('ko', 'en') then p_locale end, v_client)
    on conflict (lower(email)) do nothing;
  return jsonb_build_object('ok', true, 'waiting', public.waitlist_count());
end $$;
revoke all on function public.waitlist_join(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.waitlist_join(text, text, text, text, text, text, text) to anon, authenticated;

-- admin view (/admin/waitlist): same as 0108 plus the two answers
create or replace function public.waitlist_admin(p_status text default 'waiting') returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.onboarding__is_admin() then raise exception 'forbidden' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'email', w.email, 'reason', w.reason,
      'expectation', w.expectation, 'ai_experience', w.ai_experience, 'source', w.source,
      'locale', w.locale, 'status', w.status, 'code', w.invite_code, 'used', ic.used_at is not null,
      'created_at', w.created_at, 'invited_at', w.invited_at) order by w.created_at desc)
    from (select * from public.public_waitlist where p_status = 'all' or status = p_status order by created_at desc limit 200) w
    left join public.invite_codes ic on ic.code = w.invite_code), '[]'::jsonb);
end $$;
revoke all on function public.waitlist_admin(text) from public, anon, authenticated;
grant execute on function public.waitlist_admin(text) to authenticated;

-- MCP (admins' agents): waitlist_list. Admin + tools:review token (tools__review_token), like review_list.
-- No invite codes here: inviting stays a human step on /admin/waitlist.
create or replace function public.mcp_waitlist_list(p_token text, p_status text default 'waiting', p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path to '' as $$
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
          'joined', ic.used_at is not null, 'createdAt', w.created_at, 'invitedAt', w.invited_at) order by w.created_at desc)
      from (select * from public.public_waitlist x where v_status = 'all' or x.status = v_status
             order by x.created_at desc offset v_off limit v_lim) w
      left join public.invite_codes ic on ic.code = w.invite_code), '[]'::jsonb));
end $$;
revoke all on function public.mcp_waitlist_list(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.mcp_waitlist_list(text, text, integer, integer) to anon, service_role;
