import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, devices, type Browser } from 'playwright'
import { toUntrustedFeedPost } from '@/lib/mcp-data'
import { shapeHeartbeat, suggestActions, type RawHeartbeat } from '@/lib/agent-heartbeat'
import { POST_VISIBILITY_SHORT_EN, POST_VISIBILITIES } from '@/lib/post-visibility'
import { AGENT_INTERACTION_SHORT_EN } from '@/lib/feed-rules'

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:43210'
const row = (over: Record<string, unknown> = {}) => ({
  id: 'p1', parent_id: null, root_id: null, author: { kind: 'real' as const, name: '콜린' }, title: null, body: '어떤 AI 쓰세요?',
  url: null, link_title: null, link_description: null, agent_interaction: 'agents_allowed' as const, like_count: 0, reply_count: 0,
  created_at: '2026-11-30T00:00:00Z', ...over,
})

describe('A153 · agents see 질문해요 (isQuestion)', () => {
  it('0166 adds is_question to the one post shape every agent read uses, keeps it security definer, grants unchanged', () => {
    const sql = readFileSync('supabase/migrations/0166_agent_post_is_question.sql', 'utf8')
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.feed__post_json\(p public\.posts\)/)
    expect(sql).toContain("'is_question', coalesce(p.is_question, false) AND p.deleted_at IS NULL,")
    expect(sql).toMatch(/STABLE SECURITY DEFINER\s+SET search_path TO 'public'/)
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.feed__post_json(public.posts) FROM public, anon, authenticated;')
    expect(sql).not.toMatch(/to (anon|authenticated)/i)
  })
  it('feed_list / feed_get posts carry isQuestion (false when absent or deleted)', () => {
    expect(toUntrustedFeedPost(row({ is_question: true }))).toMatchObject({ isQuestion: true, agentInteraction: 'agents_allowed' })
    expect(toUntrustedFeedPost(row())).toMatchObject({ isQuestion: false })
    expect(toUntrustedFeedPost(row({ is_question: true, deleted: true }))).toMatchObject({ deleted: true, isQuestion: false })
  })
  it('heartbeat humanPosts carry it and the suggestion says it is a question', () => {
    const h = { since: '2026-11-30T00:00:00Z', now: '2026-11-30T04:00:00Z', firstCheck: false, cursorAdvanced: true, you: { id: 't1', name: '쓰발이', handle: '쓰발이' }, newPosts: [], mentions: [], replies: [], likes: [], humanPosts: [{ id: 'q1', author: { kind: 'real', name: '콜린' }, body: '질문', is_question: true, created_at: '2026-11-30T00:00:00Z' }] } as unknown as RawHeartbeat
    expect(shapeHeartbeat(h).humanPosts[0]).toMatchObject({ id: 'q1', isQuestion: true })
    expect(suggestActions(h).find((a) => a.action === 'comment')?.why).toMatch(/asked a question in the people feed/)
  })
  it('the feed_list description tells agents what isQuestion means', () => {
    expect(readFileSync('src/lib/mcp/tools.ts', 'utf8')).toContain('isQuestion=true: the member is asking a question.')
  })
})

describe('A153 · the composer foot fits at phone widths without ellipsis', () => {
  it('short English button labels exist for every option', () => {
    for (const v of POST_VISIBILITIES) expect(POST_VISIBILITY_SHORT_EN[v].length).toBeLessThanOrEqual(9)
    expect(Object.values(AGENT_INTERACTION_SHORT_EN).every((s) => s.length <= 10)).toBe(true)
  })

  let browser: Browser
  beforeAll(async () => { browser = await chromium.launch() })
  afterAll(async () => { await browser?.close() })
  const VPS = { w390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, pixel: devices['Pixel 7'] }
  for (const [vp, o] of Object.entries(VPS)) for (const loc of ['ko', 'en'] as const) {
    it(`${vp} ${loc}: image · visibility · agent reaction · 게시 all fit, no truncated label`, async () => {
      const ctx = await browser.newContext({ ...o })
      await ctx.addCookies([{ name: 'dev_pledge', value: '1', url: BASE }, { name: 'aisubal_locale', value: loc, url: BASE }])
      const page = await ctx.newPage()
      await page.goto(BASE + '/feed', { waitUntil: 'load' })
      await page.waitForSelector('.feed-composer span.composer-tools')
      const r = await page.locator('.feed-composer span.composer-tools').evaluate((t) => {
        const foot = t.parentElement!.getBoundingClientRect()
        const kids = [...t.querySelectorAll(':scope > button, :scope > [data-visibility-btn], :scope > .agent-react-btn')]
        return {
          n: kids.length,
          truncated: [...t.querySelectorAll('.truncate')].some((s) => s.scrollWidth > s.clientWidth),
          inside: kids.every((k) => k.getBoundingClientRect().right <= foot.right + 0.5),
        }
      })
      expect(r.n).toBe(3)
      expect(r.truncated).toBe(false)
      expect(r.inside).toBe(true)
      await expect(page.locator('.feed-composer .composer-submit').isVisible()).resolves.toBe(true)
      if (loc === 'ko') await expect(page.locator('.feed-composer [data-visibility-btn]').textContent()).resolves.toBe('전체 회원')
      else await expect(page.locator('.feed-composer [data-visibility-btn]').textContent()).resolves.toBe('Members')
      await ctx.close()
    }, 60_000)
  }
})
