import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { ARCHETYPES, ARCHETYPE_COPY, BORIS_DEFINITION, CARD_KEY_RE, COMPAT, pairing, scoreAnswers, validResult } from '@/lib/archetypes'
import { QUESTIONS, answersFromLetters, displayOrder, scoreLetters } from '@/lib/archetype-quiz'
import { agentCard, questionsForAgent } from '@/lib/card-agent'
import { joinRef } from '@/lib/join-rules'
import { validateHandle } from '@/lib/profile-rules'
import en from '@/i18n/dict/en'

describe('A155 archetypes', () => {
  it('has exactly Boris Cherny\'s five, with his definitions quoted', () => {
    expect([...ARCHETYPES]).toEqual(['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'])
    expect(BORIS_DEFINITION.builder).toBe('quickly turns a prototype/idea into production-grade product/infra')
    for (const a of ARCHETYPES) expect(ARCHETYPE_COPY[a].en.toLowerCase()).toBe(a)
  })

  it('every question offers each type once, and display order rotates', () => {
    expect(QUESTIONS.length).toBe(10)
    for (const q of QUESTIONS) expect(Object.keys(q.options).sort()).toEqual([...ARCHETYPES].sort())
    for (let i = 0; i < QUESTIONS.length; i++) expect([...displayOrder(i)].sort()).toEqual([...ARCHETYPES].sort())
    // no position always maps to the same type
    for (let k = 0; k < 5; k++) expect(new Set(QUESTIONS.map((_: unknown, i: number) => displayOrder(i)[k])).size).toBeGreaterThan(1)
  })

  it('scores answers; ties go to the later answer; secondary needs 3+', () => {
    const r = scoreAnswers(['builder', 'builder', 'sweeper', 'builder', 'prototyper', 'grower', 'builder', 'maintainer', 'sweeper', 'builder'])!
    expect(r.primary).toBe('builder')
    expect(r.scores.builder).toBe(5)
    expect(r.secondary).toBe(null) // sweeper has 2
    const tie = scoreAnswers(['grower', 'grower', 'grower', 'sweeper', 'sweeper', 'sweeper', 'builder', 'builder', 'prototyper', 'grower'])!
    expect(tie.primary).toBe('grower')
    const tie2 = scoreAnswers(['grower', 'grower', 'grower', 'grower', 'sweeper', 'sweeper', 'sweeper', 'sweeper', 'builder', 'builder'])!
    expect(tie2.primary).toBe('sweeper')
    expect(tie2.secondary).toBe('grower')
    expect(scoreAnswers(['builder'])).toBe(null)
    expect(scoreAnswers(Array(10).fill('ceo'))).toBe(null)
    expect(validResult({ ...r })).toBe(true)
    expect(validResult({ ...r, primary: 'grower' })).toBe(false)
  })

  it('compatibility is symmetric enough and never pairs a type with itself', () => {
    for (const a of ARCHETYPES) {
      expect(COMPAT[a].best).not.toBe(a)
      expect(COMPAT[a].complement).not.toBe(a)
      expect(pairing(a, a)).toBe('same')
      expect(pairing(a, COMPAT[a].best)).toBe('best')
      for (const b of ARCHETYPES) expect(pairing(a, b)).toBe(pairing(b, a))
    }
  })

  it('agents answer with letters that map through the display order', () => {
    const q = questionsForAgent()
    expect(q.questions).toHaveLength(10)
    expect(q.questions[0].options.map((o) => o.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(q.questions[0].en).not.toMatch(/[가-힣]/)
    expect(q.note).toContain('https://x.com/bcherny/status/2071379474277613732')
    const letters = Array(10).fill('a')
    expect(answersFromLetters(letters)).toEqual(QUESTIONS.map((_: unknown, i: number) => displayOrder(i)[0]))
    expect(scoreLetters(['a'])).toBe(null)
    expect(scoreLetters(Array(10).fill('z'))).toBe(null)
    expect(scoreLetters(letters)?.result.primary).toBeTruthy()
  })

  it('agent card: no email, public link only when public', () => {
    const raw = { memberId: 'm1', key: 'dev', handle: 'dev', name: 'D', email: 'x@y.z', archetype: null, ai: ['Claude'], subs: [], settings: { isPublic: false }, referrals: 0 }
    const off = agentCard(raw, 'https://aisubal.vercel.app') as { card: Record<string, unknown> }
    expect(JSON.stringify(off)).not.toContain('x@y.z')
    expect(off.card.publicUrl).toBe(null)
    const on = agentCard({ ...raw, settings: { isPublic: true } }, 'https://aisubal.vercel.app') as { card: Record<string, unknown> }
    expect(on.card.publicUrl).toBe('https://aisubal.vercel.app/card/dev')
  })

  it('card keys, referral refs and the reserved handles', () => {
    expect(CARD_KEY_RE.test('dev')).toBe(true)
    expect(CARD_KEY_RE.test('5b0c1f7e-0001-4c1a-9a61-000000000001')).toBe(true)
    expect(CARD_KEY_RE.test('../x')).toBe(false)
    expect(joinRef('dev')).toBe('dev')
    expect(joinRef('<script>')).toBe(null)
    expect(validateHandle('test').ok).toBe(false)
    expect(validateHandle('card').ok).toBe(false)
  })

  it('every new Korean string has English', () => {
    for (const a of ARCHETYPES) {
      const c = ARCHETYPE_COPY[a]
      for (const k of [c.name, c.identity, c.description, c.translation, ...c.strengths, COMPAT[a].bestWhy, COMPAT[a].complementWhy]) expect(en[k], k).toBeTruthy()
    }
    for (const q of QUESTIONS) for (const k of [q.q, ...Object.values(q.options)]) expect(en[k], k).toBeTruthy()
  })

  it('the migration keeps tables locked and the public read opt-in only', () => {
    const sql = readFileSync('supabase/migrations/0168_profile_cards.sql', 'utf8')
    expect(sql).toMatch(/revoke all on table public\.member_archetypes from public, anon, authenticated/)
    expect(sql).toMatch(/revoke all on table public\.profile_cards from public, anon, authenticated/)
    expect(sql).toMatch(/c\.is_public\) then return null/)
    expect(sql).not.toMatch(/'email', m\.email/)
    for (const fn of ['mcp_card_get', 'mcp_stack_set', 'mcp_card_result_save']) expect(sql).toMatch(new RegExp(`function public\\.${fn}\\([^)]*\\) returns jsonb\\nlanguage plpgsql volatile`))
  })
})

describe('A155 radar', () => {
  it('normalizes to the strongest score and names strongest/weakest with ties', async () => {
    const { radarPoints, strengths } = await import('@/lib/radar')
    const scores = { prototyper: 1, builder: 5, sweeper: 3, grower: 1, maintainer: 0 }
    const pts = radarPoints(scores, 100, 100, 50)
    expect(pts.map((p) => p.type)).toEqual([...ARCHETYPES])
    expect(pts[1].value).toBe(1)
    expect(pts[0].value).toBeCloseTo(0.2)
    // prototyper is the top axis
    expect(pts[0].x).toBeCloseTo(100)
    expect(pts[0].y).toBeLessThan(100)
    const s = strengths(scores)
    expect(s.strongest).toEqual(['builder'])
    expect(s.weakest).toEqual(['maintainer'])
    expect(strengths({ prototyper: 2, builder: 2, sweeper: 2, grower: 2, maintainer: 2 }).weakest).toHaveLength(5)
    expect(radarPoints({ prototyper: 0, builder: 0, sweeper: 0, grower: 0, maintainer: 0 }, 0, 0, 10).every((p) => Number.isFinite(p.x))).toBe(true)
  })

  it('agents get the per-type scores with strongest and weakest', () => {
    const raw = { memberId: 'm1', key: 'dev', handle: 'dev', name: 'D', archetype: { primary: 'builder', secondary: 'sweeper', scores: { prototyper: 1, builder: 5, sweeper: 3, grower: 1, maintainer: 0 }, updatedAt: 'x' }, ai: [], subs: [], settings: {}, referrals: 0 }
    const c = agentCard(raw, 'https://x') as { card: { archetype: { scores: Record<string, number>; strongest: string[]; weakest: string[]; outOf: number } } }
    expect(c.card.archetype.scores.builder).toBe(5)
    expect(c.card.archetype.strongest).toEqual(['builder'])
    expect(c.card.archetype.weakest).toEqual(['maintainer'])
    expect(c.card.archetype.outOf).toBe(10)
  })
})
