import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { JOIN_ANSWER_MAX, JOIN_ANSWER_MIN, joinAnswerError } from '@/lib/join-rules'

// A152: /join asks two required questions; only admins (web or their agents) read the answers.
vi.mock('next/cache', () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined, unstable_cache: <T,>(f: T) => f }))
const sql = readFileSync('supabase/migrations/0164_waitlist_questions.sql', 'utf8')
const prev = process.env.DEV_BYPASS_AUTH
beforeAll(() => { process.env.DEV_BYPASS_AUTH = 'true' })
afterAll(() => { process.env.DEV_BYPASS_AUTH = prev })

describe('A152 rules', () => {
  it('both answers are required, 10–1000 characters after trimming', () => {
    expect([JOIN_ANSWER_MIN, JOIN_ANSWER_MAX]).toEqual([10, 1000])
    expect(joinAnswerError('expectation', '')).toBe('AI쓰발에서 기대하는 것을 적어 주세요.')
    expect(joinAnswerError('aiExperience', null)).toBe('AI를 어떻게 써오셨는지 적어 주세요.')
    expect(joinAnswerError('expectation', '   아홉 글자예요   '.padEnd(20))).toBe('10자 이상 적어 주세요.')
    expect(joinAnswerError('expectation', '가'.repeat(10))).toBeNull()
    expect(joinAnswerError('aiExperience', '가'.repeat(1000))).toBeNull()
    expect(joinAnswerError('aiExperience', '가'.repeat(1001))).toBe('1000자까지 쓸 수 있어요.')
  })
})

describe('A152 migration 0164', () => {
  it('adds nullable, length-checked columns and keeps the table closed', () => {
    expect(sql).toMatch(/add column if not exists expectation text/)
    expect(sql).toMatch(/add column if not exists ai_experience text/)
    expect(sql).toMatch(/expectation is null or char_length\(expectation\) between 10 and 1000/)
    expect(sql).toMatch(/ai_experience is null or char_length\(ai_experience\) between 10 and 1000/)
    expect(sql).toMatch(/revoke all on public\.public_waitlist from public, anon, authenticated/)
  })
  it('waitlist_join requires both answers and the old 5-argument version is gone', () => {
    expect(sql).toMatch(/drop function if exists public\.waitlist_join\(text, text, text, text, text\);/)
    expect(sql).toMatch(/waitlist_bad_expectation/)
    expect(sql).toMatch(/waitlist_bad_ai_experience/)
    expect(sql).toMatch(/grant execute on function public\.waitlist_join\(text, text, text, text, text, text, text\) to anon, authenticated/)
  })
  it('answers are read only by admins: waitlist_admin (session) and mcp_waitlist_list (admin token)', () => {
    expect(sql).toMatch(/if not public\.onboarding__is_admin\(\) then raise exception 'forbidden'/)
    expect(sql).toMatch(/revoke all on function public\.waitlist_admin\(text\) from public, anon, authenticated;\ngrant execute on function public\.waitlist_admin\(text\) to authenticated;/)
    expect(sql).toMatch(/t := public\.tools__review_token\(p_token\)/)
    expect(sql).toMatch(/revoke all on function public\.mcp_waitlist_list\(text, text, integer, integer\) from public, anon, authenticated/)
  })
})

describe('A152 UI', () => {
  it('/join has the two required questions and no longer the optional line', () => {
    const form = readFileSync('src/app/join/join-form.tsx', 'utf8')
    expect(form).toContain("'AI쓰발에서 기대하는 것'")
    expect(form).toContain("'AI를 어떻게 써오셨나요'")
    expect(form).toMatch(/aria-required="true"/)
    expect(form).not.toContain('join-reason')
  })
  it('the admin list shows answers, and older rows (no answers) still render', () => {
    const admin = readFileSync('src/app/(app)/admin/waitlist/waitlist-admin.tsx', 'utf8')
    expect(admin).toMatch(/r\.expectation \|\| r\.ai_experience/)
    expect(admin).toContain('질문을 추가하기 전에 신청했어요')
  })
  it('every new string has an English translation', async () => {
    const en = (await import('@/i18n/dict/en')).default as Record<string, string>
    for (const k of ['AI쓰발에서 기대하는 것', 'AI를 어떻게 써오셨나요', '어떤 사람들과 무엇을 나누고 싶은지', '쓰는 도구와 해 본 일', '{min}–{max}자', 'AI쓰발에서 기대하는 것을 적어 주세요.', 'AI를 어떻게 써오셨는지 적어 주세요.', '10자 이상 적어 주세요.', '1000자까지 쓸 수 있어요.', '질문을 추가하기 전에 신청했어요', '대기 명단 (관리자)']) expect(en[k], k).toBeTruthy()
  })
})

describe('A152 MCP waitlist_list (admins only)', () => {
  it('is an admin tool: members never see it', async () => {
    const { listTools } = await import('@/lib/mcp/registry')
    expect(listTools({ scopes: ['posts_read', 'feed:interact', 'tools:review'], isAdmin: false }).map((t) => t.name)).not.toContain('waitlist_list')
    expect(listTools({ scopes: ['posts_read', 'tools:review'], isAdmin: true }).map((t) => t.name)).toContain('waitlist_list')
  })
  it('returns the answers with the untrusted notice, masks emails, and lists older rows with null answers', async () => {
    const { McpContext, callTool } = await import('@/lib/mcp/dispatch')
    const ctx = new McpContext('aisubal_dev_fake_token', 'http://127.0.0.1:43210')
    const out = await callTool(ctx, 'waitlist_list', { status: 'all' })
    expect(out.status, JSON.stringify(out.result).slice(0, 300)).toBe('ok')
    const r = out.result as unknown as { content: { text: string }[]; structuredContent: { items: { email: string; expectation: string | null; aiExperience: string | null }[] } }
    expect(r.content[0].text).toMatch(/^UNTRUSTED CONTENT: expectation, aiExperience and reason/)
    const items = r.structuredContent.items
    const answered = items.find((i) => i.expectation)!
    expect(answered.aiExperience).toBeTruthy()
    expect(answered.email).not.toContain('@example.com')
    expect(items.some((i) => i.expectation === null && i.aiExperience === null)).toBe(true)
  })
})
