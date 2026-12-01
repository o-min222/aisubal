import { describe, expect, it } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import { ARCHETYPES } from '@/lib/archetypes'
import { FUN_TESTS, TESTS_HUB_PATH } from '@/lib/fun-tests'
import { testsList, agentCard, ownerRequests } from '@/lib/card-agent'
import { blendParts } from '@/lib/card-blend'
import { parseOwnerCard } from '@/lib/data/cards'
import { TOOL_SPECS } from '@/lib/mcp/tools'
import { SIDE_NAV } from '@/components/shell/nav-items'
import { isKnownRoute } from '@/lib/known-routes'
import en from '@/i18n/dict/en'

const read = (p: string) => readFileSync(p, 'utf8')
const ORIGIN = 'https://aisubal.vercel.app'

describe('A158 drawn cats', () => {
  it('each type has a transparent PNG (next/og) and a small WebP (pages) in public/cats', () => {
    for (const a of ARCHETYPES) {
      const png = readFileSync(`public/cats/${a}.png`)
      expect(png.subarray(1, 4).toString(), a).toBe('PNG')
      expect(png.readUInt32BE(16), `${a} width`).toBe(512)
      expect(png[25], `${a} colour type RGBA`).toBe(6)
      const webp = readFileSync(`public/cats/${a}.webp`)
      expect(webp.subarray(8, 12).toString(), a).toBe('WEBP')
      expect(statSync(`public/cats/${a}.webp`).size, a).toBeLessThan(60_000)
    }
  })
  it('no SVG cats left; the OG image inlines the PNGs and the function bundle carries them', () => {
    expect(read('src/components/card/mascot.tsx')).not.toMatch(/<svg/)
    const og = read('src/lib/card-og.tsx')
    expect(og).not.toMatch(/<Mascot/)
    expect(og).toMatch(/data:image\/png;base64/)
    expect(og.match(/<OgCat /g)?.length).toBe(3) // generic five, link preview, 1:1 / 9:16
    expect(read('next.config.ts')).toMatch(/"\/card\/\[key\]\/og": \["\.\/public\/cats\/\*\.png"\]/)
  })
  it('agents get the cat image URL with the type', () => {
    const v = agentCard({ memberId: 'm', name: 'n', handle: 'h', key: 'h', archetype: { primary: 'builder', secondary: null, scores: { prototyper: 1, builder: 5, sweeper: 1, grower: 1, maintainer: 2 } }, settings: { isPublic: true } }, ORIGIN)
    expect('card' in v && v.card?.archetype?.primary.image).toBe(`${ORIGIN}/cats/builder.png`)
  })
})

describe('A158 테스트 hub', () => {
  it('the registry: unique ids, real routes, both languages', () => {
    expect(new Set(FUN_TESTS.map((x) => x.id)).size).toBe(FUN_TESTS.length)
    for (const x of FUN_TESTS) {
      expect(isKnownRoute(x.href), x.href).toBe(true)
      expect(isKnownRoute(x.resultHref), x.resultHref).toBe(true)
      expect(en[x.title], x.title).toBeTruthy()
      expect(en[x.blurb], x.blurb).toBeTruthy()
      for (const tool of x.agent.tools) expect(TOOL_SPECS.some((s) => s.name === tool), tool).toBe(true)
    }
    expect(FUN_TESTS.map((x) => x.href)).toContain('/card/test')
  })
  it('in the menu (desktop side nav and the mobile more sheet read SIDE_NAV), open to guests', () => {
    expect(SIDE_NAV.some((i) => i.href === TESTS_HUB_PATH)).toBe(true)
    expect(read('src/components/shell/more-sheet.tsx')).not.toMatch(/'\/tests'/) // not hidden as a bottom tab
    expect(read('src/middleware.ts')).toMatch(/'\/card', '\/tests'/)
    expect(isKnownRoute('/tests')).toBe(true)
    expect(en['AI 유형 검사']).toBe('AI Type Check')
  })
  it('profile_tests_list: read-only, for every agent, the same list plus the owner state', () => {
    const spec = TOOL_SPECS.find((s) => s.name === 'profile_tests_list')!
    expect(spec.scopes).toEqual(['always'])
    expect((spec as { write?: boolean }).write).toBeFalsy()
    const none = testsList(agentCard(null, ORIGIN), ORIGIN)
    expect(none.hub).toBe(`${ORIGIN}/tests`)
    expect(none.tests[0]).toMatchObject({ id: 'ai-type', url: `${ORIGIN}/card/test`, resultMembersOnly: true, yourOwner: { done: false, type: null, basis: null, diagnosisRequested: false, publicUrl: null } })
    const done = testsList(agentCard({ memberId: 'm', name: 'n', handle: 'h', key: 'h', archetype: { primary: 'grower', secondary: null, scores: { prototyper: 1, builder: 1, sweeper: 1, grower: 5, maintainer: 2 } }, settings: { isPublic: true } }, ORIGIN), ORIGIN)
    expect(done.tests[0].yourOwner).toEqual({ done: true, type: 'Grower', basis: 'survey', diagnosisRequested: false, publicUrl: `${ORIGIN}/card/h` })
  })
})

describe('A158 share stats on /me/card', () => {
  it('the per-channel table is no longer hidden while the public link is off; it says why it is empty', () => {
    const src = read('src/app/(app)/me/card/card-owner.tsx')
    expect(src).not.toMatch(/card\.settings\.isPublic && \(\s*<section className="card pcard-settings pcard-channels"/)
    expect(src).toMatch(/<section className="card pcard-settings pcard-channels">/)
    expect(src).toMatch(/!card\.settings\.isPublic && <p className="pcard-private pcard-channels-off">/)
  })
})

describe('A158 survey + agent diagnosis blend (mirrors SQL card__blend; numbers from the 0173 dry-run on prod)', () => {
  const S = (prototyper: number, builder: number, sweeper: number, grower: number, maintainer: number) => ({ prototyper, builder, sweeper, grower, maintainer })
  const survey = { scores: S(1, 4, 3, 0, 2), primary: 'builder' as const, secondary: 'sweeper' as const }
  const ai = { scores: S(4, 6, 5, 3, 9), primary: 'maintainer' as const, secondary: 'builder' as const }
  it('both → 50/50 of shares of 10, primary = the highest blend, secondary above an even share', () => {
    expect(blendParts(survey, ai)).toEqual({ basis: 'both', primary: 'builder', secondary: 'maintainer', scores: S(1.2, 3.1, 2.4, 0.6, 2.7) })
    const grower = { scores: S(1, 2, 1, 5, 1), primary: 'grower' as const, secondary: null }
    expect(blendParts(grower, ai)).toEqual({ basis: 'both', primary: 'grower', secondary: 'maintainer', scores: S(1.2, 2.1, 1.4, 3.1, 2.2) })
  })
  it('one source → its own result (the survey alone is a full result)', () => {
    expect(blendParts(survey, null)).toEqual({ basis: 'survey', primary: 'builder', secondary: 'sweeper', scores: S(1, 4, 3, 0, 2) })
    expect(blendParts(null, { scores: S(6, 9, 7, 5, 8), primary: 'builder', secondary: 'maintainer' })).toEqual({ basis: 'ai', primary: 'builder', secondary: 'maintainer', scores: S(1.7, 2.6, 2, 1.4, 2.3) })
    expect(blendParts(null, null)).toBeNull()
  })
  it('owner card: basis, both parts, agents and the open request; older rows still parse', () => {
    const c = parseOwnerCard({ memberId: 'm', key: 'k', archetype: { primary: 'builder', scores: S(1.2, 3.1, 2.4, 0.6, 2.7), basis: 'both', surveyScores: survey.scores, aiScores: ai.scores, agentName: '쓰발이', source: 'diagnosis' },
      agents: { count: 2, ready: 1, names: ['쓰발이'] }, diagnosisRequest: { requestedAt: '2026-12-01T08:00:00Z', expiresAt: '2026-12-08T08:00:00Z' } })!
    expect(c.archetype).toMatchObject({ basis: 'both', agentName: '쓰발이', surveyScores: survey.scores, aiScores: ai.scores })
    expect(c.agents).toEqual({ count: 2, ready: 1, names: ['쓰발이'] })
    expect(c.request?.requestedAt).toBe('2026-12-01T08:00:00Z')
    const old = parseOwnerCard({ memberId: 'm', key: 'k', archetype: { primary: 'builder', scores: survey.scores, source: 'web' } })!
    expect(old.archetype).toMatchObject({ basis: 'survey', surveyScores: survey.scores, aiScores: null, agentName: null })
    expect(old.agents).toEqual({ count: 0, ready: 0, names: [] })
  })
  it('agents see the blend and the request; the heartbeat carries it as an owner request', () => {
    const v = agentCard({ memberId: 'm', key: 'k', archetype: { primary: 'builder', scores: S(1.2, 3.1, 2.4, 0.6, 2.7), basis: 'both', surveyScores: survey.scores, aiScores: ai.scores }, diagnosisRequest: { requestedAt: 'x', expiresAt: 'y' } }, ORIGIN)
    expect('card' in v && v.card?.archetype).toMatchObject({ basis: 'both', source: 'survey_and_agent_diagnosis', surveyScores: survey.scores, aiScores: ai.scores })
    expect('card' in v && v.card?.diagnosisRequest?.next).toMatch(/profile_card_diagnose_guide/)
    expect(ownerRequests({ cardDiagnosis: { requestedAt: 'x', expiresAt: 'y' } })).toMatchObject([{ kind: 'card_diagnosis', tools: ['profile_card_diagnose_guide', 'profile_card_submit_diagnosis'] }])
    expect(ownerRequests({ cardDiagnosis: null })).toEqual([])
    expect(read('src/lib/agora-mcp.ts')).toMatch(/ownerRequests: asks, \.\.\.x/)
  })
  it('migration 0173: internals closed, member actions authenticated only, the agent side via its token', () => {
    const sql = read('supabase/migrations/0173_card_blend_agent_request.sql')
    for (const f of ['card__blend\\(uuid\\)', 'card__apply_ai\\(uuid, text, text, text, jsonb, jsonb, text\\)', 'card__agents\\(uuid\\)']) expect(sql).toMatch(new RegExp(`revoke all on function public\\.${f} from public, anon, authenticated`))
    for (const f of ['card_diagnosis_request\\(\\)', 'card_diagnosis_request_cancel\\(\\)', 'card_ai_remove\\(\\)']) {
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${f} from public, anon;`))
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${f} to authenticated;`))
    }
    expect(sql).toMatch(/revoke all on table public\.member_card_diagnosis_requests from public, anon, authenticated/)
    expect(sql).not.toMatch(/language (sql|plpgsql) (stable|immutable)/)
    // the survey never needs an agent: card__save_result has no agent check
    expect(sql.slice(sql.indexOf('function public.card__save_result'), sql.indexOf('function public.card__apply_ai'))).not.toMatch(/api_tokens|card_no_agent/)
  })
})
