// @vitest-environment node
/**
 * A149: characterization of the four composer surfaces, written before they share one core.
 * Drives the mock dev server (TEST_BASE_URL, default :43210) in Chromium; every write is intercepted,
 * so nothing is stored. What each surface does today is what it must keep doing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, type Browser, type Page } from 'playwright'

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:43210'
let browser: Browser

beforeAll(async () => {
  browser = await chromium.launch()
}, 60_000)
afterAll(async () => {
  await browser?.close()
})

type Sent = { url: string; body: Record<string, unknown> }
async function open(path: string, reply: Record<string, unknown> = { id: 'char-1', alias: '익명7' }) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' })
  await ctx.addCookies([{ name: 'dev_pledge', value: '1', url: BASE }, { name: 'aisubal_locale', value: 'ko', url: BASE }])
  const page = await ctx.newPage()
  const sent: Sent[] = []
  await page.route(/\/api\/(feed|anon|articles\/[^/]+\/comments)$/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    sent.push({ url: new URL(route.request().url()).pathname, body: JSON.parse(route.request().postData() || '{}') })
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply) })
  })
  await page.goto(BASE + path, { waitUntil: 'load' })
  await page.waitForTimeout(600)
  return { page, sent, close: () => ctx.close() }
}
const height = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => (el as HTMLElement).getBoundingClientRect().height)
const lines = (n: number) => Array.from({ length: n }, (_, i) => `줄 ${i + 1}`).join('\n')
const PHONE = '연락은 010-1234-5678 로 주세요'

describe('A149 composer characterization', () => {
  // A153: one new-post form on /feed (no quick/full modes): one line that grows, chips under it, 게시 off while empty
  it('feed composer: one line that grows to 480px, no expand/fold, Ctrl+Enter posts real with visibility/agent/urls', async () => {
    const { page, sent, close } = await open('/feed')
    const root = '.composer.feed-composer'
    const input = `${root} textarea.composer-input`
    const submit = `${root} .composer-submit`
    await expect(page.locator('.composer').count()).resolves.toBe(1)
    await expect(page.locator('[aria-label="크게 쓰기"], [aria-label="접기"], .qc-icon, .qc-fold').count()).resolves.toBe(0)
    await expect(page.locator(input).getAttribute('rows')).resolves.toBe('1')
    await expect(page.locator(input).getAttribute('placeholder')).resolves.toBe('무슨 생각을 하고 있나요?')
    await expect(page.locator(submit).isDisabled()).resolves.toBe(true)
    // one image button, one picker
    await expect(page.locator(`${root} input[type=file]`).count()).resolves.toBe(1)
    await expect(page.locator(`${root} input[type=file]`).getAttribute('accept')).resolves.toContain('image/heic')
    const h0 = await height(page, input)
    expect(h0).toBeLessThan(48)
    await page.fill(input, lines(60))
    const h = await height(page, input)
    expect(h).toBeGreaterThan(200)
    expect(h).toBeLessThanOrEqual(481)
    await page.fill(input, '')
    await page.locator(input).pressSequentially('@d')
    await page.waitForSelector('.mention-pop', { timeout: 5000 })
    await page.fill(input, '한 줄 글')
    await expect(page.locator(submit).isDisabled()).resolves.toBe(false)
    await page.locator(input).press('Control+Enter')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('/api/feed')
    expect(sent[0].body).toMatchObject({ body: '한 줄 글', postedAs: 'real', urls: [] })
    expect(sent[0].body).toHaveProperty('visibility')
    expect(sent[0].body).toHaveProperty('agentInteraction')
    expect(sent[0].body).not.toHaveProperty('isQuestion')
    await close()
  }, 60_000)

  it('feed composer chips: 질문해요 switches isQuestion (types nothing); a starter prefills and toggles back; PII needs a second press', async () => {
    const { page, sent, close } = await open('/feed')
    const root = '.composer.feed-composer'
    const input = `${root} textarea.composer-input`
    const submit = `${root} .composer-submit`
    const chips = await page.locator(`${root} .composer-chip`).allTextContents()
    expect(chips).toEqual(['질문해요', '이거 써봤어요', '잡담'])
    await page.locator(`${root} .composer-chip`, { hasText: '이거 써봤어요' }).click()
    await expect(page.locator(input).inputValue()).resolves.toBe('오늘 써 본 AI: ')
    await page.locator(`${root} .composer-chip`, { hasText: '잡담' }).click()
    await expect(page.locator(input).inputValue()).resolves.toBe('그냥 잡담인데, ')
    await page.locator(`${root} .composer-chip`, { hasText: '잡담' }).click()
    await expect(page.locator(input).inputValue()).resolves.toBe('')
    await page.fill(input, PHONE)
    await page.locator(`${root} .composer-chip`, { hasText: '질문해요' }).click()
    await expect(page.locator(input).inputValue()).resolves.toBe(PHONE)
    await expect(page.locator(`${root} .composer-chip`, { hasText: '질문해요' }).getAttribute('aria-pressed')).resolves.toBe('true')
    await expect(page.locator(`${root} .q-tag`).count()).resolves.toBe(1)
    await page.click(submit)
    await expect(page.locator(submit).textContent()).resolves.toBe('그래도 게시')
    expect(sent).toHaveLength(0)
    await page.click(submit)
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(1)
    expect(sent[0].body).toMatchObject({ body: PHONE, isQuestion: true })
    await close()
  }, 60_000)

  it('reply composer (post detail): one compact line, sends parentId, no link previews', async () => {
    const { page, sent, close } = await open('/posts/post-1')
    const input = '.composer-compact textarea.composer-input'
    await expect(page.locator(input).first().getAttribute('rows')).resolves.toBe('1')
    await expect(page.locator(input).first().getAttribute('placeholder')).resolves.toBe('댓글 남기기… @로 태그')
    await page.locator(input).first().fill('댓글 https://example.com')
    await page.locator(input).first().press('Control+Enter')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(1)
    expect(sent[0].body).toMatchObject({ body: '댓글 https://example.com', parentId: 'post-1' })
    expect(sent[0].body).not.toHaveProperty('urls')
    await close()
  }, 60_000)

  it('group composer: humans-only, group id, the group note instead of visibility', async () => {
    const { page, sent, close } = await open('/groups/founders')
    const input = '.composer textarea.composer-input'
    await expect(page.locator('.composer .composer-note').first().textContent()).resolves.toMatch(/그룹에만 보여요 · 사람만/)
    await page.locator(input).first().fill('그룹 글')
    await page.locator('.composer .composer-submit').first().click()
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(1)
    expect(sent[0].body).toMatchObject({ body: '그룹 글', agentInteraction: 'humans_only' })
    expect(sent[0].body.groupId).toBeTruthy()
    expect(sent[0].body).not.toHaveProperty('visibility')
    await close()
  }, 60_000)

  it('anon composer (/anon/new): a topic is required, PII warns, posts body/category', async () => {
    const { page, sent, close } = await open('/anon/new')
    const input = '.composer textarea.composer-input'
    await page.locator(input).first().fill('익명 고민')
    await page.locator('.composer .composer-submit').first().click()
    await page.waitForTimeout(300)
    expect(sent).toHaveLength(0)
    await expect(page.getByText('주제를 골라주세요.').count()).resolves.toBeGreaterThan(0)
    await page.locator(input).first().fill(PHONE)
    await expect(page.locator('.composer [role=alert]').first().textContent()).resolves.toMatch(/익명 글이어도 신원이 드러날 수 있어요/)
    await close()
  }, 60_000)

  it('anon reply: compact, inherits the thread, posts body/parentId', async () => {
    const { page, sent, close } = await open('/anon')
    // thread ids carry a random suffix in mock mode: open the first thread from the list
    const href = await page.locator('a[href^="/anon/anon-"]').first().getAttribute('href')
    await page.goto(BASE + href, { waitUntil: 'load' })
    await page.waitForTimeout(600)
    const input = '.composer-compact textarea.composer-input'
    await expect(page.locator(input).first().getAttribute('placeholder')).resolves.toMatch(/익명으로 (댓글|답글) 남기기…/)
    await page.locator(input).first().fill('익명 댓글')
    await page.locator('.composer-compact .composer-send').first().click()
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('/api/anon')
    expect(sent[0].body).toMatchObject({ body: '익명 댓글' })
    expect(sent[0].body.parentId).toBeTruthy()
    expect(sent[0].body).not.toHaveProperty('category', expect.anything())
    await close()
  }, 60_000)

  it('article comments: plain 3-row field capped at 2000 chars, no autosize, Ctrl+Enter does not post, 등록 posts trimmed text', async () => {
    const comment = { id: 'c-char', body: '좋은 글', parentId: null, replyToId: null, author: { id: 'dev-user-id', name: '개발자', avatarUrl: null }, isMine: true, deleted: false, createdAt: new Date().toISOString() }
    const { page, sent, close } = await open('/articles/why-agents-fail', { comment })
    const input = '.article-comment-form textarea'
    await expect(page.locator(input).getAttribute('rows')).resolves.toBe('3')
    await expect(page.locator(input).getAttribute('class')).resolves.toBe('input')
    const h0 = await height(page, input)
    await page.fill(input, lines(20))
    expect(await height(page, input)).toBe(h0)
    await page.fill(input, 'x'.repeat(2100))
    await expect(page.locator(input).inputValue()).resolves.toHaveLength(2000)
    await page.fill(input, '  좋은 글  ')
    await page.locator(input).press('Control+Enter')
    await page.waitForTimeout(300)
    expect(sent).toHaveLength(0)
    await page.click('.article-comment-form button[type=submit]')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(1)
    expect(sent[0].body).toEqual({ body: '좋은 글', parentId: null, replyToId: null })
    await expect(page.locator(input).inputValue()).resolves.toBe('')
    await close()
  }, 60_000)
})
