import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { DAILY_QUOTES, dailyQuote, kstDayNumber } from '@/lib/daily-quote'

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

  it('stays static: no fetch, no data layer, nothing server-only in the module the loading screen ships', () => {
    for (const f of ['src/lib/daily-quote.ts', 'src/components/shell/daily-quote.tsx']) {
      const s = readFileSync(f, 'utf8')
      expect(s).not.toMatch(/fetch\(|@\/lib\/data|supabase|server-only|next\/headers/)
    }
  })

  it('is on the opening screens', () => {
    expect(readFileSync('src/app/(app)/feed/loading.tsx', 'utf8')).toContain('<TimelineSkeleton quote />')
    expect(readFileSync('src/app/(app)/loading.tsx', 'utf8')).toContain('<PageSkeleton quote />')
    expect(readFileSync('src/app/(app)/feed/page.tsx', 'utf8')).toContain('<DailyQuote />')
    expect(readFileSync('src/components/shell/member-shell.tsx', 'utf8')).toContain('<OpeningTracker />')
  })
})
