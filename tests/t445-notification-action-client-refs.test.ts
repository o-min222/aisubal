import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * t445u: the bell's server action renders notification rows from whatever page the bell is on, and that page's
 * client manifest only lists client components its own tree imports. A client component inside the rows
 * (<T>, UserAvatar …) broke the bell on /me/card, /settings, /card/*, /tests ("페이지를 불러올 수 없어요").
 * So everything the action renders must be server markup (next/link is on every page).
 */
const ROOT = 'src/'
function resolve(spec: string, from: string): string | null {
  const base = spec.startsWith('@/') ? ROOT + spec.slice(2) : spec.startsWith('.') ? new URL(spec, 'file:///' + from).pathname.slice(1) : null
  if (!base) return null
  for (const ext of ['', '.tsx', '.ts', '/index.tsx', '/index.ts']) if (existsSync(base + ext) && !(base + ext).endsWith('/') && /\.tsx?$/.test(base + ext)) return base + ext
  return null
}
function clientModulesReachedFrom(entry: string): string[] {
  const seen = new Set<string>(), client: string[] = []
  const walk = (f: string) => {
    if (seen.has(f)) return
    seen.add(f)
    const src = readFileSync(f, 'utf8')
    if (f !== entry && /^\s*['"]use client['"]/.test(src)) { client.push(f); return }
    // value imports only: `import type` and type-only re-exports carry no client reference
    for (const m of src.matchAll(/^import\s+(?!type\s)[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
      const r = resolve(m[1], f)
      if (r) walk(r)
    }
  }
  walk(entry)
  return client
}

describe('t445u notification rows are server markup', () => {
  it('the bell action reaches no client component', () => {
    expect(clientModulesReachedFrom('src/app/actions/notifications.tsx')).toEqual([])
  })
  it('the walker does see client components (guards the guard)', () => {
    expect(clientModulesReachedFrom('src/components/notifications/notification-bell.tsx')).toContain('src/i18n/t.tsx')
  })
})
