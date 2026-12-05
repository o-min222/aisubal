begin;
-- t463u: rolled-back check of 0177 on a database where it is applied. Fixtures are labelled '[테스트] 곧 삭제해요' and never persist.
create temp table t463_result(step text, ok boolean, detail text);
do $t$
declare
  v_owner uuid; v_owner_auth uuid; v_other uuid; v_cid text := 't463-test-client';
  v_mine uuid; v_theirs uuid; v_r jsonb; v_row public.api_tokens%rowtype; v_n int;
  v_ch text := 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  h_old text := encode(extensions.digest('t463-old-static-bearer-xxxxxxxx', 'sha256'), 'hex');
  h_pend text := encode(extensions.digest('t463-pending-bearer-xxxxxxxxxxx', 'sha256'), 'hex');
begin
  select member_id into v_owner from public.api_tokens where id::text like '65cde65d%';
  select auth_id into v_owner_auth from public.members where id = v_owner;
  select id into v_other from public.members where id <> v_owner and signup_completed_at is not null and not is_banned limit 1;
  insert into public.oauth_clients (client_id, client_name, redirect_uris) values (v_cid, '[테스트] 곧 삭제해요', array['cursor://anysphere.cursor-mcp/oauth/callback']);
  insert into public.api_tokens (member_id, name, agent_name, token_hash, token_prefix, scopes, pledge_signed_at, pending_token_hash, pending_token_prefix, pending_created_at)
    values (v_owner, '[테스트] 곧 삭제해요', '[테스트] 곧 삭제해요', h_old, 'aisubal_0000', 'posts_read', now(), h_pend, 'aisubal_1111', now()) returning id into v_mine;
  insert into public.api_tokens (member_id, name, agent_name, token_hash, token_prefix, scopes)
    values (v_other, '[테스트] 곧 삭제해요', '[테스트] 곧 삭제해요', encode(extensions.digest('t463-other-member-bearer-xxxxx', 'sha256'), 'hex'), 'aisubal_2222', 'posts_read') returning id into v_theirs;
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_auth, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_owner_auth::text, true);

  select count(*) into v_n from public.oauth_my_agents(v_cid) a where a.id = v_mine and a.kind = 'token';
  insert into t463_result values ('list includes my token agent', v_n = 1, null);
  select count(*) into v_n from public.oauth_my_agents(v_cid) a where a.id = v_theirs;
  insert into t463_result values ('list excludes other member', v_n = 0, null);
  select count(*) into v_n from public.oauth_my_agents(v_cid) a where a.id::text like '65cde65d%';
  insert into t463_result values ('list includes 쓰발이 (read only)', v_n = 1, null);

  begin
    perform public.oauth_code_create(repeat('a',64), v_cid, 'cursor://anysphere.cursor-mcp/oauth/callback', v_ch, array['agora:read','agora:write'], '[테스트] 곧 삭제해요', v_theirs, null);
    insert into t463_result values ('other member token_id rejected', false, 'accepted!');
  exception when others then
    insert into t463_result values ('other member token_id rejected', sqlerrm = 'token_not_found', sqlerrm);
  end;

  perform public.oauth_code_create(repeat('b',64), v_cid, 'cursor://anysphere.cursor-mcp/oauth/callback', v_ch, array['agora:read','agora:write'], 'ignored name', v_mine, null);
  insert into t463_result values ('own token_id accepted', true, null);

  v_r := public.oauth_token_exchange(repeat('b',64), v_cid, 'cursor://anysphere.cursor-mcp/oauth/callback', v_ch, repeat('c',64), 'aisubal_3333', repeat('d',64), 3600, 2592000);
  insert into t463_result values ('exchange returns same id', (v_r->>'tokenId')::uuid = v_mine, coalesce(v_r->>'error', ''));
  select * into v_row from public.api_tokens where id = v_mine;
  insert into t463_result values ('identity kept (name, pledge)', v_row.agent_name = '[테스트] 곧 삭제해요' and v_row.pledge_signed_at is not null, null);
  insert into t463_result values ('converted to oauth', v_row.oauth_client_id = v_cid and v_row.access_expires_at > now(), null);
  insert into t463_result values ('old static bearer dead', (public.api__find_token('t463-old-static-bearer-xxxxxxxx')).id is null, null);
  insert into t463_result values ('pending bearer dead', (public.api__find_token('t463-pending-bearer-xxxxxxxxxxx')).id is null and v_row.pending_token_hash is null, null);
  select count(*) into v_n from public.my_agent_activity() a where a.token_id = v_mine and a.refresh_alive;
  insert into t463_result values ('activity: refresh alive', v_n = 1, null);
  select count(*) into v_n from public.my_agent_activity() a where a.token_id = v_theirs;
  insert into t463_result values ('activity: other member hidden', v_n = 0, null);
  select count(*) into v_n from public.api_tokens where id = v_theirs and token_prefix = 'aisubal_2222' and oauth_client_id is null;
  insert into t463_result values ('other member row untouched', v_n = 1, null);
end $t$;
select * from t463_result;

rollback;
