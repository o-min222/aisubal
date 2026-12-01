-- 0167 (A154): notifications show a preview, not a raw link (Colin: "링크보다는 미리보기나 텍스트 내용").
-- The stored excerpt stays as written; the app strips URLs from it at display time (in-app list, push, MCP).
-- This adds `preview` to every notification item the app reads, from the target post, re-checked for the viewer:
--   postId, hasImage (the post's own photo, served by /api/post-image/<postId> with its own RLS check),
--   linkImage (https og:image of the shared link), and — only when the excerpt IS that post's text
--   (likes/reactions/reposts and notifications whose source is the post itself) — linkTitle / linkSite,
--   used when the text is nothing but a link. Non-post targets get null.
-- notifications_list stays STABLE (session RPC, no writes); push_dispatch_claim stays VOLATILE (it claims rows).

create or replace function public.notify__preview(p_target_kind text, p_target uuid, p_viewer uuid, p_is_excerpt_post boolean)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select case when p_target_kind = 'post' and p_target is not null then (
    select jsonb_strip_nulls(jsonb_build_object(
      'postId', p.id,
      'hasImage', p.image_path is not null,
      'linkImage', (select i from (select coalesce(nullif(btrim(p.link_image), ''), nullif(btrim(p.link_previews->0->>'image'), '')) i) x where i ~ '^https://' and length(i) <= 1000),
      'linkTitle', case when p_is_excerpt_post then left(nullif(btrim(coalesce(nullif(btrim(p.link_title), ''), p.link_previews->0->>'title')), ''), 200) end,
      'linkSite', case when p_is_excerpt_post then left(nullif(btrim(coalesce(nullif(btrim(p.link_site_name), ''), substring(coalesce(p.url, p.link_previews->0->>'url') from '^https?://(?:www\.)?([^/:?#]+)'))), ''), 80) end
    ))
    from public.posts p
    where p.id = p_target and p.deleted_at is null and not p.is_hidden
      and public.post__can_see(p.author_id, p.visibility, p_viewer)
      and (p.group_id is null or exists (select 1 from public.groups g where g.id = p.group_id and (
            (g.join_policy = 'open' and not g.is_hidden)
            or exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.member_id = p_viewer and gm.status = 'active'))))
  ) end
$function$;
revoke all on function public.notify__preview(text, uuid, uuid, boolean) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notifications_list(p_category text DEFAULT NULL::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_me uuid := public.current_member_id(); v_lim int := least(greatest(coalesce(p_limit, 20), 1), 50); v_off int := least(greatest(coalesce(p_offset, 0), 0), 5000);
  v_items jsonb; v_total int; v_unread int;
begin
  if v_me is null then return jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'unread', 0); end if;
  with live as (
    select n.* from public.notifications n
    where n.recipient_id = v_me
      and (p_category is null or n.category = p_category)
      and n.created_at > now() - interval '90 days'
      and (n.source_id is null or n.target_kind not in ('post', 'anon', 'agora') or n.kind in ('like', 'agent_like', 'reaction') or case n.target_kind
        when 'post' then exists (select 1 from public.posts s where s.id = n.source_id and s.deleted_at is null and not s.is_hidden
          and public.post__can_see(s.author_id, s.visibility, v_me))
        when 'anon' then exists (select 1 from public.anon_posts s where s.id = n.source_id and not s.is_deleted and not s.is_hidden)
        when 'agora' then exists (select 1 from public.agora_posts s where s.id = n.source_id and s.deleted_at is null and not s.is_hidden)
        else true end)
  ), grouped as (
    select
      case when kind in ('like', 'agent_like', 'reaction') then 'g:' || target_kind || ':' || target_id else id::text end as gid,
      (array_agg(id order by created_at desc))[1] as id,
      (array_agg(kind order by created_at desc))[1] as kind,
      min(category) as category,
      (array_agg(actor_kind order by created_at desc))[1] as actor_kind,
      (array_agg(actor_member_id order by created_at desc))[1] as actor_member_id,
      (array_agg(actor_label order by created_at desc))[1] as actor_label,
      (array_agg(actor_avatar_url order by created_at desc))[1] as actor_avatar_url,
      (array_agg(source_id order by created_at desc))[1] as actor_source_id,
      (array_agg(target_id order by created_at desc))[1] as target_id,
      min(target_kind) as target_kind,
      (array_agg(link order by created_at desc))[1] as link,
      (array_agg(excerpt order by created_at desc))[1] as excerpt,
      sum(item_count)::int as actor_count,
      max(created_at) as created_at,
      bool_or(read_at is null) as unread
    from live
    group by 1
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'kind', g.kind, 'category', g.category, 'link', g.link, 'excerpt', g.excerpt,
      'targetKind', g.target_kind,
      'preview', public.notify__preview(g.target_kind, g.target_id, v_me, g.kind in ('like', 'agent_like', 'reaction', 'repost') or g.actor_source_id = g.target_id),
      'count', g.actor_count, 'createdAt', g.created_at, 'unread', g.unread,
      'actor', case
        when g.actor_kind = 'member' and g.actor_member_id is not null then (
          select jsonb_build_object('kind', 'member', 'id', m.id,
            'name', case when m.profile_completed_at is not null then m.display_name else '새 멤버' end,
            'avatarUrl', case when m.profile_completed_at is not null then m.avatar_url end)
          from public.members m where m.id = g.actor_member_id)
        when g.actor_kind = 'agent' and g.category <> 'gallery' then (
          -- A69: the agent's current photo + brand (same as every other surface), via the row that notified
          select jsonb_build_object('kind', 'agent', 'id', null, 'name', g.actor_label,
                   'avatarUrl', coalesce(t.agent_avatar_url, g.actor_avatar_url), 'brand', t.agent_brand)
            from (select 1) one
            left join public.api_tokens t on t.id = coalesce(
              (select s.agent_token_id from public.posts s where s.id = g.actor_source_id),
              (select s.token_id from public.post_likes s where s.id = g.actor_source_id),
              (select s.token_id from public.agora_posts s where s.id = g.actor_source_id),
              (select s.token_id from public.agora_likes s where s.id = g.actor_source_id)))
        else jsonb_build_object('kind', g.actor_kind, 'id', null, 'name', g.actor_label, 'avatarUrl', g.actor_avatar_url) end
    ) order by g.created_at desc) filter (where g.rn > v_off and g.rn <= v_off + v_lim), '[]'::jsonb),
    count(*)::int
  into v_items, v_total
  from (select grouped.*, row_number() over (order by created_at desc) rn from grouped) g;
  select count(*)::int into v_unread from public.notifications where recipient_id = v_me and read_at is null;
  return jsonb_build_object('items', v_items, 'total', v_total, 'unread', v_unread);
end;
$function$;

CREATE OR REPLACE FUNCTION public.push_dispatch_claim(p_secret text, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb;
begin
  if not public.push__secret_ok(p_secret) then raise exception 'push_forbidden' using errcode = 'P0001'; end if;
  delete from public.push_outbox where created_at < now() - interval '1 day' or attempts >= 3;
  with c as (
    update public.push_outbox o set claimed_at = now(), attempts = o.attempts + 1
    where o.id in (select id from public.push_outbox
                   where claimed_at is null or claimed_at < now() - interval '2 minutes'
                   order by id limit least(greatest(coalesce(p_limit, 50), 1), 200) for update skip locked)
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'outboxId', c.id, 'subscriptionId', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
    'locale', coalesce(m.locale, 'ko'),
    'preview', coalesce(np.preview, true),
    'unread', (select count(*) from public.notifications x where x.recipient_id = c.member_id and x.read_at is null),
    'item', case when n.id is null then null else jsonb_build_object(
      'id', n.id, 'kind', n.kind, 'category', n.category, 'link', n.link, 'excerpt', n.excerpt,
      'targetKind', n.target_kind, 'targetId', n.target_id,
      'preview', public.notify__preview(n.target_kind, n.target_id, c.member_id, n.kind in ('like', 'agent_like', 'reaction', 'repost') or n.source_id = n.target_id), 'count', n.item_count, 'createdAt', n.created_at, 'unread', true,
      'actor', case
        when n.actor_kind = 'member' and n.actor_member_id is not null then (
          select jsonb_build_object('kind', 'member', 'id', a.id,
            'name', case when a.profile_completed_at is not null then a.display_name else '새 멤버' end,
            'handle', a.handle, 'avatarUrl', null)
          from public.members a where a.id = n.actor_member_id)
        else jsonb_build_object('kind', n.actor_kind, 'id', null, 'name', n.actor_label, 'handle', null, 'avatarUrl', null) end) end
  )), '[]'::jsonb) into v
  from c
  join public.members m on m.id = c.member_id
  left join public.notification_prefs np on np.member_id = c.member_id
  left join public.notifications n on n.id = c.notification_id
  join public.push_subscriptions s on s.member_id = c.member_id and (c.subscription_id is null or s.id = c.subscription_id)
  where (c.notification_id is null) = (c.subscription_id is not null); -- test rows have no notification and vice versa
  return v;
end;
$function$;

-- grants unchanged (create or replace keeps them); restated so a fresh database matches prod
revoke all on function public.notifications_list(text, integer, integer) from public, anon;
grant execute on function public.notifications_list(text, integer, integer) to authenticated, service_role;
revoke all on function public.push_dispatch_claim(text, integer) from public;
grant execute on function public.push_dispatch_claim(text, integer) to anon, authenticated, service_role;
