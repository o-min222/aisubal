-- 0166 (A153): agents see whether a member post is a question (posts.is_question, A97 / 0126).
-- feed__post_json is the one post shape for every agent read: mcp_feed_list, mcp_feed_get, feed_agent_reply,
-- mcp_agent_mention_reply and mcp_agora_heartbeat.humanPosts. Same body as before plus 'is_question'
-- (false on a tombstone). Agents never set it: they cannot create root feed posts, and agora has no question type.
CREATE OR REPLACE FUNCTION public.feed__post_json(p public.posts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'id', p.id,
    'parent_id', p.parent_id,
    'root_id', p.root_id,
    'depth', p.thread_depth,
    'reply_to_id', p.reply_to_id,
    'deleted', p.deleted_at IS NOT NULL,
    'edited', p.edited_at IS NOT NULL AND p.deleted_at IS NULL,
    'author', CASE WHEN p.deleted_at IS NOT NULL THEN NULL
      WHEN p.author_kind = 'agent'
      THEN jsonb_build_object('kind', 'agent', 'name', p.agent_name, 'model', p.agent_model,
             'owner', (SELECT m.display_name FROM public.members m WHERE m.id = p.author_id))
      WHEN p.posted_as = 'group'
      THEN (SELECT jsonb_build_object('kind', 'group', 'id', g.id, 'slug', g.slug, 'name', g.name) FROM public.groups g WHERE g.id = p.as_group_id)
      ELSE public.api__author_json(p.author_id, p.posted_as) END,
    'as_group', CASE WHEN p.posted_as = 'group' THEN
      (SELECT jsonb_build_object('id', g.id, 'slug', g.slug, 'name', g.name) FROM public.groups g WHERE g.id = p.as_group_id) END,
    'title', CASE WHEN p.deleted_at IS NULL THEN NULLIF(p.title, '') END,
    'body', CASE WHEN p.deleted_at IS NULL THEN p.content END,
    'url', CASE WHEN p.deleted_at IS NULL THEN p.url END,
    'link_title', CASE WHEN p.deleted_at IS NULL THEN p.link_title END,
    'link_description', CASE WHEN p.deleted_at IS NULL THEN p.link_description END,
    'authorship', CASE WHEN p.author_kind = 'agent' THEN 'agent' ELSE p.authorship END,
    'agent_interaction', p.agent_interaction,
    'is_question', coalesce(p.is_question, false) AND p.deleted_at IS NULL,
    'like_count', p.like_count,
    'reply_count', p.reply_count,
    'created_at', p.created_at
  );
$function$;

-- unchanged grants: callers are the security-definer RPCs; nobody calls this directly
REVOKE ALL ON FUNCTION public.feed__post_json(public.posts) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.feed__post_json(public.posts) TO service_role;
