import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * t446u: a client component importing (even transitively) a module that imports node:crypto made the bundler ship
 * crypto-browserify (~157 KB gzip) to the browser, and its vm.runInThisContext was blocked by the CSP on every
 * load (two /api/csp-report calls per page). lib/feedback (shell, for 화면 피드백 members) and
 * lib/mcp/tools-version (AgentList) did. Client code must not reach a Node built-in.
 */
const BUILTIN = /^(node:)?(crypto|buffer|stream|zlib|fs|path|os|util|vm|http|https|net|tls|child_process|worker_threads)$/
const resolve = (spec: string, from: string): string | null => {
  const base = spec.startsWith('@/') ? 'src/' + spec.slice(2) : spec.startsWith('.') ? new URL(spec, 'file:///' + from).pathname.slice(1) : null
  if (!base) return null
  for (const ext of ['.tsx', '.ts', '/index.tsx', '/index.ts', '']) if (existsSync(base + ext) && /\.tsx?$/.test(base + ext)) return base + ext
  return null
}
const IMPORTS = /^(?:import|export)\s+(?!type\s)[^'"]*?from\s+['"]([^'"]+)['"]/gm

function builtinPaths(entry: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const stack: [string, string[]][] = [[entry, [entry]]]
  while (stack.length) {
    const [f, path] = stack.pop()!
    if (seen.has(f)) continue
    seen.add(f)
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORTS)) {
      if (BUILTIN.test(m[1])) { out.push(`${path.join(' → ')} → ${m[1]}`); continue }
      const r = resolve(m[1], f)
      if (r) stack.push([r, [...path, r]])
    }
  }
  return out
}

describe('t446u client bundles carry no Node built-ins', () => {
  const clients = execSync(`rg -l "^['\\"]use client['\\"]" src`, { encoding: 'utf8' }).trim().split('\n')
  it('finds the client components', () => expect(clients.length).toBeGreaterThan(50))
  it('no client component reaches node:crypto (or another built-in)', () => {
    expect(clients.flatMap(builtinPaths)).toEqual([])
  })
  it('the walker catches a server module (guards the guard)', () => {
    expect(builtinPaths('src/lib/feedback-signature.ts').join()).toContain('node:crypto')
    expect(builtinPaths('src/app/api/tokens/route.ts').join()).toContain('crypto')
  })
})
