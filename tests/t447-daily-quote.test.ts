import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { DAILY_QUOTES, dailyQuote, kstDayNumber } from '@/lib/daily-quote'
import { SPLASH_KEY, SPLASH_MAX_MS, SPLASH_MIN_MS, SPLASH_OS, SPLASH_OS_ICON_VW, SPLASH_SKIP_RE, splashBootScript, splashCss, squirclePath } from '@/lib/launch-splash'
import { SPLASH_ICON_URI } from '@/lib/launch-splash-icon'
import manifest from '@/app/manifest'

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

type Env = { path: string; search?: string; standalone?: boolean; seen?: boolean; readyState?: string; ua?: string; dark?: boolean; referrer?: string; screenH?: number; innerH?: number }
function runSplash(env: Env, devForce = false) {
  const attrs = new Map<string, string>()
  const style = new Map<string, string>()
  const store = new Map<string, string>(env.seen ? [[SPLASH_KEY, '1']] : [])
  const timers: { ms: number; fn: () => void }[] = []
  const listeners: Record<string, (() => void)[]> = {}
  let now = 0
  const metaAttrs = new Map<string, string>([['content', env.dark ? '#0f0f0f' : '#f7f7f7']])
  const meta = { getAttribute: (k: string) => metaAttrs.get(k) ?? null, setAttribute: (k: string, v: string) => void metaAttrs.set(k, v) }
  const window: Record<string, unknown> = {
    matchMedia: (q: string) => ({ matches: Boolean(env.standalone) && q.includes('standalone') }),
  }
  const ORIGIN = 'https://aisubal.vercel.app'
  const sandbox = {
    window,
    location: { pathname: env.path, search: env.search ?? '', origin: ORIGIN },
    screen: { height: env.screenH ?? 832 },
    innerHeight: env.innerH ?? 744,
    navigator: { userAgent: env.ua ?? 'Mozilla/5.0 (Linux; Android 10; K) Chrome/157 Mobile' },
    performance: { now: () => now },
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    setTimeout: (fn: () => void, ms: number) => void timers.push({ ms: now + ms, fn }),
    document: {
      readyState: env.readyState ?? 'loading',
      referrer: env.referrer ?? '',
      documentElement: {
        setAttribute: (k: string, v: string) => void attrs.set(k, v),
        removeAttribute: (k: string) => void attrs.delete(k),
        classList: { contains: (c: string) => c === 'dark' && Boolean(env.dark) },
        style: { setProperty: (k: string, v: string) => void style.set(k, v), removeProperty: (k: string) => void style.delete(k) },
      },
      querySelector: () => meta,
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
  return { cy: () => style.get('--ls-oscy'), mode: () => attrs.get('data-splash-mode'), themeColor: () => metaAttrs.get('content'), state: () => attrs.get('data-splash'), get shown() { return attrs.has('data-splash') }, store, advance, fire: (ev: string) => listeners[ev]?.forEach((f) => f()), setNow: (n: number) => { now = n } }
}

describe('t447u launch splash: when it shows', () => {
  it('every launch of the installed app, the first /feed load per tab session', () => {
    expect(runSplash({ path: '/feed', standalone: true }).shown).toBe(true)
    expect(runSplash({ path: '/', standalone: true }).shown).toBe(true)
    expect(runSplash({ path: '/feed' }).shown).toBe(true)
    // t450u: Chrome keeps the app's sessionStorage across close-and-reopen; a later launch still gets the splash
    expect(runSplash({ path: '/feed', standalone: true, seen: true }).shown).toBe(true)
    expect(runSplash({ path: '/feed', seen: true }).shown).toBe(false)
    const first = runSplash({ path: '/feed' })
    expect(first.store.get(SPLASH_KEY)).toBe('1')
  })

  it('not when the document was opened from inside the app', () => {
    expect(runSplash({ path: '/feed', standalone: true, referrer: 'https://aisubal.vercel.app/settings' }).shown).toBe(false)
    expect(runSplash({ path: '/feed', standalone: true, referrer: 'https://www.google.com/' }).shown).toBe(true)
    expect(runSplash({ path: '/feed', standalone: true, referrer: 'https://aisubal.vercel.app.evil.com/' }).shown).toBe(true)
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

  it('is an overlay only: hidden by default, inline critical CSS, no fade under reduced motion', () => {
    const css = splashCss()
    expect(css.startsWith('.launch-splash{display:none}')).toBe(true)
    expect(css).toContain('@media (prefers-reduced-motion:reduce){html[data-splash] .launch-splash{transition:none}}')
    expect(readFileSync('src/app/layout.tsx', 'utf8')).toContain('splashCss()')
    expect(readFileSync('src/app/globals.css', 'utf8')).not.toContain('.launch-splash')
  })
})

describe('t449u launch splash: continuous with the OS splash', () => {
  it('continues the system launch screen: manifest background and theme colour, no name', () => {
    const m = manifest()
    expect(SPLASH_OS.background).toBe(m.background_color)
    expect(SPLASH_OS.themeColor).toBe(m.theme_color)
    expect(splashCss()).toContain(`background:${m.background_color}`)
    expect(readFileSync('src/components/launch-splash.tsx', 'utf8')).not.toContain('ls-name')
  })

  it('uses the OS look for the installed app on Android, the theme look elsewhere', () => {
    expect(runSplash({ path: '/feed', standalone: true }).mode()).toBe('os')
    expect(runSplash({ path: '/feed', standalone: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }).mode()).toBe('theme')
    expect(runSplash({ path: '/feed' }).mode()).toBe('theme')
  })

  it('keeps the OS splash status bar colour until it goes, then the theme colour', () => {
    const s = runSplash({ path: '/feed', standalone: true, dark: true })
    expect(s.themeColor()).toBe(SPLASH_OS.themeColor)
    s.fire('DOMContentLoaded'); s.advance(SPLASH_MIN_MS)
    expect(s.themeColor()).toBe('#0f0f0f')
  })

  it('os look: the large launcher squircle, 61% of the screen width, centred on the physical screen', () => {
    expect(SPLASH_OS_ICON_VW).toBeCloseTo((290 / 474) * 100, 0)
    expect(splashCss()).toContain(`--ls-s:min(${SPLASH_OS_ICON_VW}vw,`)
    // Colin's Galaxy: 384x832 screen, 744 px viewport (status bar + 48 dp button bar) → screen centre in the viewport
    const s = runSplash({ path: '/feed', standalone: true })
    expect(s.cy()).toBe('376.0px')
    // edge-to-edge viewport: the plain middle
    expect(runSplash({ path: '/feed', standalone: true, innerH: 832 }).cy()).toBeUndefined()
    s.fire('DOMContentLoaded'); s.advance(SPLASH_MIN_MS + 400)
    expect(s.cy()).toBeUndefined()
  })

  it('draws the icon as the launcher does: central 87% of the maskable icon, squircle mask, inlined', () => {
    expect(squirclePath(1)).toBe('M0.5,0C0.1,0 0,0.1 0,0.5C0,0.9 0.1,1 0.5,1C0.9,1 1,0.9 1,0.5C1,0.1 0.9,0 0.5,0Z')
    expect(readFileSync('scripts/gen-splash-icon.py', 'utf8')).toContain('(0.8 / (66 / 108)) / 1.5')
    expect(SPLASH_ICON_URI).toMatch(/^data:image\/webp;base64,/)
    expect(SPLASH_ICON_URI.length).toBeLessThan(6000)
    const tsx = readFileSync('src/components/launch-splash.tsx', 'utf8')
    expect(tsx).toContain('src={SPLASH_ICON_URI}')
    expect(tsx).toContain('id="ls-squircle"')
  })
})
