import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { DAILY_QUOTES, dailyQuote, kstDayNumber } from '@/lib/daily-quote'
import { SPLASH_KEY, SPLASH_MAX_MS, SPLASH_MIN_MS, SPLASH_SKIP_RE, splashBootScript } from '@/lib/launch-splash'

describe('t447u 오늘의 한마디', () => {
  it('has a real list: 30+ entries, each with original, translation, author in both languages, and a source comment', () => {
    expect(DAILY_QUOTES.length).toBeGreaterThanOrEqual(30)
    for (const q of DAILY_QUOTES) {
      expect(q.en.trim()).toBe(q.en)
      expect(q.ko).toMatch(/[가-힣]/)
      expect(q.by.en).toMatch(/^[A-Z]/)
      expect(q.by.ko.length).toBeGreaterThan(1)
    }
    const src = readFileSync('src/lib/daily-quote.ts', 'utf8')
    const entries = src.split('\n').filter((l) => l.trimStart().startsWith('{ en:'))
    const sourced = src.split('\n').filter((l, i, all) => l.trimStart().startsWith('{ en:') && all[i - 1].trimStart().startsWith('//'))
    expect(entries.length).toBe(DAILY_QUOTES.length)
    expect(sourced.length).toBe(DAILY_QUOTES.length)
    expect(new Set(DAILY_QUOTES.map((q) => q.en)).size).toBe(DAILY_QUOTES.length)
  })

  it('changes at 00:00 KST, not UTC midnight', () => {
    // 2026-12-04 23:59 KST = 14:59Z, 2026-12-05 00:00 KST = 15:00Z
    expect(kstDayNumber(new Date('2026-12-04T15:00:00Z')) - kstDayNumber(new Date('2026-12-04T14:59:59Z'))).toBe(1)
    expect(dailyQuote(new Date('2026-12-04T00:00:00Z'))).toBe(dailyQuote(new Date('2026-12-04T14:59:59Z')))
    expect(dailyQuote(new Date('2026-12-04T15:00:00Z'))).not.toBe(dailyQuote(new Date('2026-12-04T14:59:59Z')))
  })

  it('visits every quote once per cycle', () => {
    const n = DAILY_QUOTES.length
    const seen = new Set(Array.from({ length: n }, (_, d) => dailyQuote(new Date(Date.UTC(2027, 0, 1) + d * 86_400_000))))
    expect(seen.size).toBe(n)
  })

  it('stays static: no fetch, no data layer in the quote module', () => {
    const s = readFileSync('src/lib/daily-quote.ts', 'utf8')
    expect(s).not.toMatch(/fetch\(|@\/lib\/data|supabase|next\/headers/)
  })

  it('is only on the launch splash, not on the feed or the loading skeletons', () => {
    expect(readFileSync('src/app/layout.tsx', 'utf8')).toContain('<LaunchSplash />')
    for (const f of ['src/app/(app)/feed/page.tsx', 'src/app/(app)/feed/loading.tsx', 'src/app/(app)/loading.tsx', 'src/components/shell/skeletons.tsx']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/DailyQuote|daily-quote/)
    }
  })
})

type Env = { path: string; search?: string; standalone?: boolean; seen?: boolean; readyState?: string }
function runSplash(env: Env, devForce = false) {
  const attrs = new Map<string, string>()
  const store = new Map<string, string>(env.seen ? [[SPLASH_KEY, '1']] : [])
  const timers: { ms: number; fn: () => void }[] = []
  const listeners: Record<string, (() => void)[]> = {}
  let now = 0
  const window: Record<string, unknown> = {
    matchMedia: (q: string) => ({ matches: Boolean(env.standalone) && q.includes('standalone') }),
  }
  const sandbox = {
    window,
    location: { pathname: env.path, search: env.search ?? '' },
    navigator: {},
    performance: { now: () => now },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    setTimeout: (fn: () => void, ms: number) => void timers.push({ ms: now + ms, fn }),
    document: {
      readyState: env.readyState ?? 'loading',
      documentElement: { setAttribute: (k: string, v: string) => void attrs.set(k, v), removeAttribute: (k: string) => void attrs.delete(k) },
      addEventListener: (ev: string, fn: () => void) => { (listeners[ev] ??= []).push(fn) },
    },
  }
  runInNewContext(splashBootScript(devForce), sandbox)
  const advance = (to: number) => {
    for (;;) {
      timers.sort((a, b) => a.ms - b.ms)
      const t = timers[0]
      if (!t || t.ms > to) break
      timers.shift(); now = t.ms; t.fn()
    }
    now = to
  }
  return { state: () => attrs.get('data-splash'), get shown() { return attrs.has('data-splash') }, store, advance, fire: (ev: string) => listeners[ev]?.forEach((f) => f()), setNow: (n: number) => { now = n } }
}

describe('t447u launch splash: when it shows', () => {
  it('cold launch of the installed app and the first /feed load in a tab; once per session', () => {
    expect(runSplash({ path: '/feed', standalone: true }).shown).toBe(true)
    expect(runSplash({ path: '/', standalone: true }).shown).toBe(true)
    expect(runSplash({ path: '/feed' }).shown).toBe(true)
    const again = runSplash({ path: '/feed', standalone: true, seen: true })
    expect(again.shown).toBe(false)
    const first = runSplash({ path: '/feed' })
    expect(first.store.get(SPLASH_KEY)).toBe('1')
  })

  it('not for shared deep links, other pages in a tab, or guests on the landing in a tab', () => {
    for (const path of ['/card/abc', '/p/xyz', '/i/CODE', '/card']) expect(runSplash({ path, standalone: true }).shown).toBe(false)
    for (const path of ['/', '/posts/1', '/settings', '/tools']) expect(runSplash({ path }).shown).toBe(false)
    expect(SPLASH_SKIP_RE.test('/pledge')).toBe(false)
  })

  it('the ?splash dev flag exists only in dev builds', () => {
    expect(runSplash({ path: '/settings', search: '?splash=1' }, true).shown).toBe(true)
    expect(runSplash({ path: '/settings', search: '?splash=1' }, false).shown).toBe(false)
    expect(splashBootScript(false)).not.toContain('splash=')
  })
})

describe('t447u launch splash: timing', () => {
  it('stays at least the minimum when the page is ready at once', () => {
    const s = runSplash({ path: '/feed' })
    s.fire('DOMContentLoaded')
    s.advance(SPLASH_MIN_MS - 1); expect(s.state()).toBe('')
    s.advance(SPLASH_MIN_MS); expect(s.state()).toBe('out')
    s.advance(SPLASH_MIN_MS + 400); expect(s.shown).toBe(false)
  })

  it('leaves as soon as the page is ready after the minimum', () => {
    const s = runSplash({ path: '/feed' })
    s.advance(1800); expect(s.state()).toBe('')
    s.fire('DOMContentLoaded'); s.advance(1800); expect(s.state()).toBe('out')
  })

  it('never longer than the maximum, even if the page is still loading', () => {
    const s = runSplash({ path: '/feed' })
    s.advance(SPLASH_MAX_MS - 1); expect(s.state()).toBe('')
    s.advance(SPLASH_MAX_MS); expect(s.state()).toBe('out')
    expect(SPLASH_MIN_MS).toBeGreaterThanOrEqual(1200)
    expect(SPLASH_MAX_MS).toBeLessThanOrEqual(2500)
  })

  it('is an overlay only: hidden by default in CSS, no fade under reduced motion', () => {
    const css = readFileSync('src/app/globals.css', 'utf8')
    expect(css).toMatch(/\.launch-splash \{ display: none; \}/)
    // the fade sits before A141's reduced-motion catch-all, which turns every transition off
    expect(css.indexOf('.launch-splash')).toBeLessThan(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'))
    expect(css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'))).toContain('transition-duration')
  })
})
