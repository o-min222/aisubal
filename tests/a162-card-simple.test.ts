import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { blendParts, combineAgents, type AgentPart } from '@/lib/card-blend'
import { chemistryRows, type ChemistryPerson } from '@/lib/chemistry'
import { ARCHETYPES } from '@/lib/archetypes'
import { DIAGNOSIS_SOURCES, diagnoseGuide, ownerRequests, parseOwnerContext } from '@/lib/card-agent'
import { DIAGNOSE_PROMPT } from '@/lib/card-diagnosis'

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')
const s = (p: number, b: number, sw: number, g: number, m: number) => ({ prototyper: p, builder: b, sweeper: sw, grower: g, maintainer: m })

describe('A162 (t438u) several agents → one AI part → 50/50 with the survey', () => {
  const a: AgentPart = { key: 'a', name: 'A', at: '2026-12-01T00:00:00Z', scores: s(8, 6, 2, 2, 2), primary: 'prototyper', secondary: 'builder' }
  const b: AgentPart = { key: 'b', name: 'B', at: '2026-12-01T01:00:00Z', scores: s(4, 8, 2, 4, 2), primary: 'builder', secondary: null }
  it('one agent keeps its own picks; several are averaged per type', () => {
    expect(combineAgents([a])).toEqual({ scores: a.scores, primary: 'prototyper', secondary: 'builder' })
    const c = combineAgents([a, b])!
    expect(c.scores).toEqual(s(6, 7, 2, 3, 2))
    expect(c.primary).toBe('builder')
    expect(c.secondary).toBe('prototyper')
    expect(combineAgents([])).toBeNull()
  })
  it('the average is what gets blended with the survey', () => {
    const survey = { scores: s(0, 10, 0, 0, 0), primary: 'builder' as const, secondary: null }
    const r = blendParts(survey, combineAgents([a, b]))!
    expect(r.basis).toBe('both')
    expect(r.primary).toBe('builder')
  })
})

describe('A162 (t437u) chemistry', () => {
  const people: ChemistryPerson[] = ARCHETYPES.map((t, i) => ({ key: `p${i}`, name: `P${i}`, avatarUrl: null, primary: t, secondary: null, relation: i % 2 ? 'follow' : 'friend' }))
  it('every pair has a label and a reason; 잘 맞는 사람 (찰떡, 보완) come first', () => {
    for (const me of ARCHETYPES) {
      const rows = chemistryRows(me, people)
      expect(rows).toHaveLength(people.length)
      for (const r of rows) expect(r.reason).toBeTruthy()
      const rank = rows.map((r) => ['chaltteok', 'bowan', 'bisut', 'jageuk'].indexOf(r.label))
      expect(rank).toEqual([...rank].sort((x, y) => x - y))
    }
  })
  it('UI: about six first, then 모두 보기; nobody → one short line for the owner (no extra CTAs, t443u), nothing on a public card', () => {
    const ui = read('src/components/card/chemistry-list.tsx')
    expect(ui).toMatch(/const FIRST = 6/)
    expect(ui).toMatch(/if \(!owner\) return null/)
    expect(ui).not.toMatch(/href="\/invites"|테스트 링크 보내기|친구 초대하기/)
    expect(ui).toMatch(/아래 공유하기로/)
  })
  it('t443u: the story and the owner page have exactly one share CTA and use 검사 wording', () => {
    const owner = read('src/app/(app)/me/card/card-owner.tsx')
    expect((owner.match(/<ShareButton/g) ?? []).length).toBe(1)
    expect(owner).toMatch(/다시 검사하기/)
    expect(owner).not.toMatch(/테스트 다시 하기/)
    for (const f of ['src/components/card/card-story.tsx', 'src/components/card/chemistry-list.tsx']) expect(read(f)).not.toMatch(/ShareButton|href="\/invites"/)
  })
  it('SQL: only connections with a type AND a public card, keyed by handle (no member ids)', () => {
    const sql = read('supabase/migrations/0175_card_agents_chemistry.sql')
    const fn = sql.slice(sql.indexOf('function public.card__chemistry'), sql.indexOf('$$;', sql.indexOf('function public.card__chemistry')))
    expect(fn).toMatch(/is_public/)
    expect(fn).not.toMatch(/'id',\s*\w+\.id/)
  })
})

describe('A162 (t439u/t440u) result-first card and one share button', () => {
  it('no show-AI / show-plans switches; the card always shows the AI list with plans', () => {
    expect(read('src/app/(app)/me/card/card-owner.tsx')).not.toMatch(/showAi|showSubs/)
    expect(read('src/app/api/card/settings/route.ts')).not.toMatch(/'showAi'|'showSubs'/)
    expect(read('src/components/card/card-story.tsx')).toMatch(/card\.stack\.length > 0/)
  })
  it('one 공유하기: native share sheet first, else the sheet with copy / SNS / images', () => {
    const b = read('src/components/card/share-button.tsx')
    expect(b).toMatch(/navigator\.share/)
    expect(b).toMatch(/링크 복사/)
    expect(b).toMatch(/format=\$\{format\}/)
    expect(read('src/app/(app)/me/card/card-owner.tsx')).toMatch(/<ShareButton/)
    expect(read('src/app/card/[key]/page.tsx')).toMatch(/<ShareButton/)
  })
  it('t442u: one read-through story, all expanded, in order; the share (or the visitor CTA) comes last', () => {
    const story = read('src/components/card/card-story.tsx')
    expect(story).not.toMatch(/<details/)
    const at = (re: RegExp) => story.search(re)
    const order = [/className="pres-hero"/, /<ArchetypeRadar/, /<TypeDetail [^>]*story/, /에이전트들의 평가/, /쓰는 AI/, /<ChemistryList/, /className="pstory-end"/].map(at)
    expect(order.every((i) => i > 0)).toBe(true)
    expect(order).toEqual([...order].sort((x, y) => x - y))
    const owner = read('src/app/(app)/me/card/card-owner.tsx')
    expect(owner.indexOf('<ShareButton')).toBeLessThan(owner.indexOf('className="powner-tools"'))
    expect(owner.indexOf('<CardStory')).toBeLessThan(owner.indexOf('className="powner-tools"'))
    const pub = read('src/app/card/[key]/page.tsx')
    expect(pub).toMatch(/나는 무슨 유형일까\?/)
    expect(pub).toMatch(/variant="light"/)
  })
})

describe('A162 (t441u) agents assess from everything they can access, not just their own sessions', () => {
  it('the guide lists every source, asks for coverage limits and passes the AI쓰발 profile', () => {
    const g = diagnoseGuide(undefined, parseOwnerContext({ posts: [{ title: 'x' }], postCount: 1, galleryUses: [], gallerySubmissions: [] }))
    expect(g.sources).toBe(DIAGNOSIS_SOURCES)
    for (const k of [/conversations and sessions/, /memory and notes/, /repos/, /connectors/, /automations/, /[Oo]ther agents/, /AI쓰발 profile/]) expect(DIAGNOSIS_SOURCES.join(' ')).toMatch(k)
    expect(g.coverage).toMatch(/coverage limits/)
    expect(g.ownerProfile?.posts).toHaveLength(1)
    expect(g.purpose).toMatch(/not taking the 10-question survey/)
    expect(diagnoseGuide(undefined, null).ownerProfile).toBeNull()
  })
  it('the copied prompt and the heartbeat payload say the same', () => {
    expect(DIAGNOSE_PROMPT.ko).toMatch(/모든 대화와 세션/)
    expect(DIAGNOSE_PROMPT.ko).toMatch(/AI쓰발 프로필/)
    expect(DIAGNOSE_PROMPT.en).toMatch(/not just this chat/)
    const [r] = ownerRequests({ cardDiagnosis: { requestedAt: '2026-12-01T00:00:00Z' } })
    expect(r.sources).toBe(DIAGNOSIS_SOURCES)
    expect(r.next).toMatch(/not just your own sessions/)
  })
  it('UI copy', () => {
    expect(read('src/components/card/agent-diagnose.tsx')).toMatch(/내 에이전트가 지금까지의 대화와 AI 활용 방식을 모두 돌아보고 유형 평가를 도와줘요/)
  })
  it('SQL: the owner context is the owner\'s own real-name posts only, through a token check', () => {
    const sql = read('supabase/migrations/0175_card_agents_chemistry.sql')
    const fn = sql.slice(sql.indexOf('function public.mcp_card_owner_context'))
    expect(fn).toMatch(/api__token_any\(p_token\)/)
    expect(fn).toMatch(/posted_as = 'real'/)
    expect(fn).toMatch(/group_id is null/)
  })
})
