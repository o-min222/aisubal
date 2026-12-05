import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { CLIENTS, oauthFor, reissueFor } from '@/lib/agent-connect'
import { agentStale, oauthAgentSince, oauthSignInEnded, pendingExpired } from '@/lib/agent-status'
import { returnsToApp } from '@/lib/oauth/core'

const read = (p: string) => readFileSync(p, 'utf8')
const URL_ = 'https://aisubal.vercel.app/api/mcp'
const SQL = read('supabase/migrations/0177_oauth_bind_token_agent.sql')
const fn = (name: string) => {
  const i = SQL.indexOf(`function public.${name}(`)
  expect(i, name).toBeGreaterThan(-1)
  return SQL.slice(i, SQL.indexOf('$$;', SQL.indexOf('$$', i) + 2))
}

describe('t463u 0177: consent can bind OAuth to an existing token agent', () => {
  it('only the signed-in member’s own live rows can be named (token-based or OAuth)', () => {
    const create = fn('oauth_code_create')
    expect(create).toContain('v_me uuid := public.current_member_id()')
    expect(create).toMatch(/t\.id = p_token_id and t\.member_id = v_me and not t\.is_revoked/)
    // a token agent is now allowed (the old check demanded oauth_client_id is not null)
    expect(create).not.toContain('oauth_client_id is not null')
    expect(create).toContain("raise exception 'token_not_found'")
  })

  it('the exchange keeps the row (identity) and ends every other credential', () => {
    const ex = fn('oauth_token_exchange')
    expect(ex).toMatch(/where id = c\.token_id and member_id = c\.member_id and not is_revoked/)
    expect(ex).toContain('token_hash = p_access_hash')
    expect(ex).toContain('pending_token_hash = null')
    expect(ex).toContain('oauth_client_id = c.client_id')
    // identity columns are never written
    for (const col of ['agent_name =', 'agent_avatar_url =', 'pledge_signed_at =', 'agent_handle =']) expect(ex).not.toContain(col)
  })

  it('lists my token agents next to same-app OAuth agents, own rows only', () => {
    const list = fn('oauth_my_agents')
    expect(list).toContain('t.member_id = public.current_member_id()')
    expect(list).toContain("case when t.oauth_client_id is null then 'token' else 'oauth' end")
    expect(list).toContain('t.oauth_client_id is null')
  })

  it('rotations: 24-hour pending window, first use also ends OAuth refresh tokens, expired pending cannot be committed', () => {
    expect(fn('api__find_token')).toContain("pending_created_at > now() - interval '24 hours'")
    const touch = fn('api__touch_token')
    expect(touch).toContain('update public.oauth_refresh_tokens set revoked_at')
    expect(fn('api_token_rotate_commit')).toContain("pending_created_at <= v_at - interval '24 hours'")
  })

  it('grants: new and changed RPCs are not callable by anon; activity is own rows only', () => {
    expect(SQL).toContain('revoke all on function public.oauth_my_agents(text) from public, anon;')
    expect(SQL).toContain('revoke all on function public.my_agent_activity() from public, anon;')
    expect(SQL).toContain('revoke all on function public.api__find_token(text) from public, anon, authenticated;')
    expect(SQL).toContain('revoke all on function public.api__touch_token(uuid, text, text) from public, anon, authenticated;')
    expect(fn('my_agent_activity')).toContain('t.member_id = public.current_member_id()')
  })

  it('a rolled-back prod check script exists for the binding (own row, other member rejected, identity kept)', () => {
    const t = read('supabase/tests/0177_oauth_bind.sql')
    expect(t).toMatch(/^begin;/)
    expect(t.trim()).toMatch(/rollback;$/)
    for (const step of ['other member token_id rejected', 'exchange returns same id', 'identity kept', 'old static bearer dead']) expect(t).toContain(step)
  })
})

describe('t463u dev mock binding (same rules as 0177)', () => {
  beforeAll(() => {
    process.env.DEV_BYPASS_AUTH = 'true'
  })

  it('rejects a token id that is not one of my agents', async () => {
    const { createCode } = await import('@/lib/data/oauth')
    const r = await createCode({ codeHash: 'h-other', clientId: 'c', redirectUri: 'cursor://anysphere.cursor-mcp/oauth/callback', challenge: 'x', scopes: ['agora:read'], agentName: 'x', tokenId: 'someone-elses-token', resource: null })
    expect(r).toEqual({ error: 'token_not_found' })
  })

  it('binding token-1 keeps its id, name and pledge and leaves one row', async () => {
    const { createCode, exchangeCode, registerClient } = await import('@/lib/data/oauth')
    const { listApiTokens } = await import('@/lib/data/tokens')
    const before = (await listApiTokens('dev')).find((t) => t.id === 'token-1')!
    const reg = await registerClient({ name: 'Grok Bot', redirectUris: ['cursor://anysphere.cursor-mcp/oauth/callback'] })
    if ('error' in reg) throw new Error(reg.error)
    const code = { codeHash: 'h-bind', clientId: reg.clientId, redirectUri: 'cursor://anysphere.cursor-mcp/oauth/callback', challenge: 'ch' }
    expect(await createCode({ ...code, scopes: ['agora:read'], agentName: 'ignored', tokenId: 'token-1', resource: null })).toEqual({ ok: true })
    const g = await exchangeCode({ ...code, accessHash: 'a'.repeat(64), accessPrefix: 'aisubal_aaaa', refreshHash: 'b'.repeat(64), accessTtl: 3600, refreshTtl: 60 })
    expect(g).toMatchObject({ tokenId: 'token-1' })
    const after = (await listApiTokens('dev')).filter((t) => t.id === 'token-1')
    expect(after).toHaveLength(1)
    expect(after[0]).toMatchObject({ oauth: true, name: before.name, agentName: before.agentName, agentHandle: before.agentHandle })
    expect(Boolean(after[0].pledgeSignedAt)).toBe(Boolean(before.pledgeSignedAt))
  })
})

describe('t463u Grok Bot connection guide', () => {
  it('Grok Bot gets the URL-only sign-in guide; only custom keeps the token method', () => {
    expect(CLIENTS.filter((c) => !oauthFor(c.id, URL_)).map((c) => c.id)).toEqual(['custom'])
    const g = JSON.stringify(oauthFor('grok_bot', URL_))
    expect(g).toContain(URL_)
    expect(g).toContain('비워 두세요')
    expect(g).not.toMatch(/Bearer|Authorization|--header/)
    expect(CLIENTS.find((c) => c.id === 'grok_bot')!.hint).toBe('URL만 넣고 로그인')
  })

  it('the Grok routine prompt says URL-only sign-in, not "the token lives in the connector"', () => {
    const src = read('src/lib/heartbeat-prompts.ts')
    expect(src).toContain('URL만 넣고 로그인')
    expect(src).not.toContain('토큰은 커넥터 설정에만 있어요')
  })

  it('the sign-in path watches for the new or re-attached agent; hourly refreshes do not count', () => {
    const now = Date.now()
    const before = new Map([['old-oauth', true], ['tok', false]])
    const list = [
      { id: 'old-oauth', name: 'a', oauth: true, createdAt: new Date(now - 9e7).toISOString(), rotatedAt: new Date(now).toISOString(), lastUsedAt: new Date(now).toISOString() },
      { id: 'tok', name: '쓰발이', oauth: true, createdAt: new Date(now - 9e8).toISOString(), rotatedAt: new Date(now).toISOString(), lastUsedAt: null, pledgeSignedAt: 'x' },
    ]
    expect(oauthAgentSince(list, before, now)).toEqual({ id: 'tok', name: '쓰발이', connected: false, pledged: true })
    expect(oauthAgentSince([list[0]], before, now)).toBeNull()
    const wizard = read('src/components/connect/connect-wizard.tsx')
    expect(wizard).toContain('OAUTH_STEPS')
    expect(wizard).toContain('grid-cols-3')
    expect(wizard).toContain('AgentPledgeCard tokenId={oauthSeen.id}')
  })
})

describe('t463u reissue sheet and menu', () => {
  it('host-specific paste steps edit the existing entry, then reconnect', () => {
    const cc = JSON.stringify(reissueFor('claude_code', URL_, 'aisubal_x'))
    expect(cc).toContain('claude mcp remove aisubal')
    expect(cc).toContain('Bearer aisubal_x')
    expect(reissueFor('cursor', URL_, 'aisubal_x').steps[0].code).toBe('"Authorization": "Bearer aisubal_x"')
    const custom = reissueFor('custom', URL_, 'aisubal_x')
    expect(custom.steps[0].code).toBe('Authorization: Bearer aisubal_x')
    const grok = reissueFor('grok_bot', URL_, 'aisubal_x')
    expect(grok.preferOAuth).toBe(true)
    expect(grok.steps[0].code).toBe(URL_)
  })

  it('the sheet uses those steps, warns before closing while pending, clears the stash on cancel', () => {
    const sheet = read('src/components/agents/token-rotate-sheet.tsx')
    expect(sheet).toContain('reissueFor(')
    expect(sheet).not.toContain('configFor(')
    expect(sheet).toContain('clearOnboardSecret(target.id)')
    expect(sheet).toContain('그래도 닫기')
    expect(sheet).toContain('먼저 위 설정을 앱에 넣고 다시 연결하세요')
  })

  it('the ⋯ menu offers 토큰 재발급 only for token agents', () => {
    expect(read('src/components/agents/agent-list.tsx')).toMatch(/\{!t\.oauth && \(\s*<DropdownMenuItem onClick=\{\(\) => setRotating/)
  })
})

describe('t463u status display and wording', () => {
  it('the OAuth warning needs a dead refresh token, not an expired hourly access token', () => {
    expect(oauthSignInEnded({ oauth: true, refreshAlive: true })).toBe(false)
    expect(oauthSignInEnded({ oauth: true, refreshAlive: null })).toBe(false)
    expect(oauthSignInEnded({ oauth: true, refreshAlive: false })).toBe(true)
    expect(oauthSignInEnded({ oauth: false, refreshAlive: false })).toBe(false)
    expect(read('src/components/agents/agent-list.tsx')).not.toContain('Date.parse(t.accessExpiresAt) < Date.now()')
  })

  it('stale after 48 hours without a tool call; pending expires after 24 hours', () => {
    const now = Date.parse('2026-12-05T00:00:00Z')
    const h = (n: number) => new Date(now - n * 3600e3).toISOString()
    expect(agentStale({ firstUsedAt: h(100), lastUsedAt: h(1), lastToolAt: h(49) }, now)).toBe(true)
    expect(agentStale({ firstUsedAt: h(100), lastUsedAt: h(1), lastToolAt: h(47) }, now)).toBe(false)
    expect(agentStale({ firstUsedAt: null, lastUsedAt: null, lastToolAt: null }, now)).toBe(false)
    expect(pendingExpired(h(25), now)).toBe(true)
    expect(pendingExpired(h(23), now)).toBe(false)
  })

  it('no user-facing 최신화 left in the agent screens', () => {
    for (const f of ['src/components/agents/agent-list.tsx', 'src/components/agents/agent-onboarding.tsx']) expect(read(f)).not.toMatch(/<T[^>]*>[^<]*최신화|s="[^"]*최신화/)
  })
})

describe('t463u consent copy and docs', () => {
  it('folds tool ids under 도구 보기 and says 앱으로 for the Cursor MCP callback', () => {
    const page = read('src/app/oauth/authorize/page.tsx')
    expect(page).toContain('CONSENT.toolsToggle')
    expect(page).toContain('<details className="oauth-tools-more">')
    expect(page).toContain('CONSENT.bindNote')
    expect(returnsToApp('cursor://anysphere.cursor-mcp/oauth/callback')).toBe(true)
    expect(returnsToApp('https://claude.ai/api/mcp/auth_callback')).toBe(false)
  })

})
