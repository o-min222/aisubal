import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// A152: a token-checking RPC must be VOLATILE. api__token records the token's last use (an UPDATE), and PostgREST
// runs STABLE / IMMUTABLE functions in a read-only transaction, so a STABLE one fails every call ("Request failed.").
const DIR = 'supabase/migrations'
const files = readdirSync(DIR).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort()

describe('A152 token-checking RPCs are volatile', () => {
  it('no function that calls api__token / tools__review_token ends up stable or immutable', () => {
    const latest = new Map<string, { file: string; nonVolatile: boolean }>()
    for (const f of files) {
      const sql = readFileSync(join(DIR, f), 'utf8')
      for (const m of sql.matchAll(/create or replace function public\.(\w+)\s*\(([\s\S]*?)\$\$([\s\S]*?)\$\$/gi)) {
        const [, name, header, body] = m
        if (!/api__token\(|tools__review_token\(/.test(body)) continue
        latest.set(name, { file: f, nonVolatile: /\b(stable|immutable)\b/i.test(header) })
      }
      for (const m of sql.matchAll(/alter function public\.(\w+)\s*\([^)]*\)\s*volatile/gi)) {
        const cur = latest.get(m[1])
        if (cur) latest.set(m[1], { file: f, nonVolatile: false })
      }
    }
    const bad = [...latest].filter(([, v]) => v.nonVolatile).map(([k, v]) => `${k} (${v.file})`)
    expect(bad).toEqual([])
    expect(latest.has('mcp_waitlist_list')).toBe(true)
  })

  it('an unmapped RPC error is logged instead of vanishing', () => {
    expect(readFileSync('src/lib/mcp-data.ts', 'utf8')).toMatch(/console\.warn\('\[mcp-data\] unmapped RPC error:'/)
  })
})
