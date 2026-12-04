import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { bearerFrom } from '@/lib/mcp/bearer'

describe('t451u /api/mcp reads the bearer token whatever the scheme case', () => {
  it('accepts Bearer, bearer and BEARER (RFC 7235: the scheme is case-insensitive)', () => {
    for (const scheme of ['Bearer', 'bearer', 'BEARER', 'BeArEr']) expect(bearerFrom(`${scheme} aisubal_abc123`)).toBe('aisubal_abc123')
    expect(bearerFrom('Bearer   aisubal_abc123  ')).toBe('aisubal_abc123')
    expect(bearerFrom('Bearer\taisubal_abc123')).toBe('aisubal_abc123')
  })

  it('rejects anything that is not one bearer token', () => {
    for (const h of [null, undefined, '', 'Bearer', 'Bearer ', 'Basic dXNlcjpwYXNz', 'Bearertoken', 'Bearer a b', 'Token aisubal_abc123'])
      expect(bearerFrom(h)).toBeNull()
  })

  it('is the parser the MCP route uses', () => {
    const route = readFileSync('src/app/api/mcp/route.ts', 'utf8')
    expect(route).toContain("bearerFrom(request.headers.get('authorization'))")
    expect(route).not.toMatch(/startsWith\('Bearer '\)/)
  })
})
