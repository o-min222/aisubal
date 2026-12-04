import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { mcpLogLine, rpcMethods } from '@/lib/mcp/log-line'
import { withStructuredContent } from '@/lib/mcp/server'

describe('t451u MCP host compatibility', () => {
  it('every tools/call result carries structuredContent (all tools declare an outputSchema)', () => {
    const text = withStructuredContent({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] })
    expect(text.structuredContent).toEqual({ text: 'a\nb' })
    const kept = withStructuredContent({ content: [{ type: 'text', text: '{}' }], structuredContent: { ok: true } })
    expect(kept.structuredContent).toEqual({ ok: true })
    expect(readFileSync('src/lib/mcp/server.ts', 'utf8')).toContain('result: withStructuredContent(outcome.result)')
    expect(readFileSync('src/lib/mcp/dispatch.ts', 'utf8')).toMatch(/structuredContent: \{ whoami, charter \}/)
  })

  it('logs one line per request without the token', () => {
    const secret = 'aisubal_' + 'f'.repeat(48)
    const h = new Headers({ authorization: `bearer ${secret}`, 'user-agent': 'Cursor/1.0', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' })
    const line = mcpLogLine('POST', h, rpcMethods([{ method: 'initialize' }, { method: 'tools/list' }]), 200)
    expect(line).toBe('[mcp] POST rpc=initialize+tools/list -> 200 auth=bearer pv=2025-06-18 accept=application/json, text/event-stream ua=Cursor/1.0')
    expect(line).not.toContain(secret)
    expect(mcpLogLine('GET', new Headers(), '', 405)).toContain('auth=none')
    expect(mcpLogLine('POST', new Headers({ authorization: 'Basic abc' }), 'x', 401)).toContain('auth=other')
    expect(rpcMethods({ jsonrpc: '2.0', id: 1, result: {} })).toBe('response')
  })

  it('OAuth discovery never lands on an HTML page', () => {
    expect(existsSync('src/app/.well-known/oauth-authorization-server/[[...path]]/route.ts')).toBe(true)
    expect(existsSync('src/app/.well-known/oauth-authorization-server/route.ts')).toBe(false)
    expect(readFileSync('src/app/.well-known/openid-configuration/route.ts', 'utf8')).toContain('status: 404')
  })
})
