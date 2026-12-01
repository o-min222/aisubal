import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseDiagnosisInput, DIAGNOSE_PROMPT, hasPrivateBits } from '@/lib/card-diagnosis'
import { diagnoseGuide } from '@/lib/card-agent'
import { aiListChanges } from '@/components/card/agent-diagnose'
import { parseOwnerCard, parseCard } from '@/lib/data/cards'
import { TOOL_SPECS as TOOLS } from '@/lib/mcp/tools'
import { ARCHETYPES, BORIS_DEFINITION } from '@/lib/archetypes'

const read = (p: string) => readFileSync(p, 'utf8')
const good = {
  scores: { prototyper: 7, builder: 9, sweeper: 4, grower: 5, maintainer: 6 },
  primary: 'builder',
  secondary: 'prototyper',
  evidence: ['새 기능을 끝까지 배포해요', '배포 전에 테스트를 요청해요', '화면 피드백을 바로 반영해요'],
  items: [{ label: 'Claude Max', subscribed: true }],
  confidence: 'mid',
  agentName: 'Grok Bot',
}

describe('A157 agent diagnosis: input rules (same as SQL mcp_card_diagnosis_submit)', () => {
  it('accepts a well-formed diagnosis', () => {
    const r = parseDiagnosisInput(good)
    expect('ok' in r && r.ok.primary).toBe('builder')
  })
  it.each([
    ['score out of range', { scores: { ...good.scores, builder: 11 } }],
    ['fractional score', { scores: { ...good.scores, sweeper: 4.5 } }],
    ['missing type', { scores: { prototyper: 1, builder: 9, sweeper: 1, grower: 1 } }],
    ['primary is not the top score', { primary: 'grower' }],
    ['secondary equals primary', { secondary: 'builder' }],
    ['too few bullets', { evidence: ['a', 'b'] }],
    ['too many bullets', { evidence: ['a', 'b', 'c', 'd', 'e', 'f'] }],
    ['bullet too long', { evidence: ['a', 'b', 'x'.repeat(161)] }],
    ['an email in evidence', { evidence: ['a', 'b', 'mailed kim@example.com about it'] }],
    ['a link in evidence', { evidence: ['a', 'b', 'see https://example.com'] }],
    ['an @handle in evidence', { evidence: ['a', 'b', 'pairs with @someone daily'] }],
    ['duplicate bullets', { evidence: ['same', 'Same', 'c'] }],
    ['bad confidence', { confidence: 'very' }],
    ['bad items', { items: [{ label: '' }] }],
    ['long agent name', { agentName: 'x'.repeat(41) }],
  ])('rejects %s', (_label, patch) => {
    expect('error' in parseDiagnosisInput({ ...good, ...patch })).toBe(true)
  })
  it('the privacy backstop leaves ordinary sentences alone', () => {
    expect(hasPrivateBits('배포 전에 권한과 RLS를 꼭 점검해요')).toBe(false)
    expect(hasPrivateBits('Ships features end to end, 3-4 a week')).toBe(false)
  })
})

describe('A157 guide + tools: enough for any agent to do it unaided', () => {
  const g = diagnoseGuide()
  it('quotes Boris for each definition and labels the rest as AI쓰발 interpretation', () => {
    expect(g.types.map((t) => t.id)).toEqual([...ARCHETYPES])
    for (const t of g.types) {
      expect(t.borisDefinition).toContain(BORIS_DEFINITION[t.id])
      expect(t.aisubalInterpretation.strengths.length).toBeGreaterThan(2)
      expect(t.evidenceRubric.signals.length).toBeGreaterThanOrEqual(3)
      expect(t).not.toHaveProperty('mascot')
    }
  })
  it('has steps, tools step, privacy rules, the consent model and a schema with a valid example', () => {
    expect(g.steps.join(' ')).toMatch(/profile_card_submit_diagnosis/)
    expect(g.privacy.join(' ')).toMatch(/never quote/i)
    expect(g.privacy.join(' ')).toMatch(/names of other people/i)
    expect(g.consent).toMatch(/pending draft/)
    expect(Object.keys(g.tools.suggestions.plans).length).toBeGreaterThan(3)
    expect(g.tools.suggestions.plans.Claude).toContain('Max')
    expect(g.purpose).toMatch(/sessions/)
    expect(g.purpose).toMatch(/not taking the 10-question survey/)
    expect('ok' in parseDiagnosisInput(g.output.example)).toBe(true)
  })
  it('two tools; the submit one says draft / confirm on /me/card and points at the guide', () => {
    const guide = TOOLS.find((t) => t.name === 'profile_card_diagnose_guide')!
    const submit = TOOLS.find((t) => t.name === 'profile_card_submit_diagnosis')!
    expect(guide.write).toBeFalsy()
    expect(submit.write).toBe(true)
    expect(submit.description).toMatch(/PENDING draft/)
    expect(submit.description).toMatch(/\/me\/card/)
    expect(submit.description).toMatch(/profile_card_diagnose_guide/)
    expect(guide.description).toMatch(/START HERE/)
  })
  it('the copyable prompt names the guide, in both languages', () => {
    expect(DIAGNOSE_PROMPT.ko).toMatch(/profile_card_diagnose_guide/)
    expect(DIAGNOSE_PROMPT.en).toMatch(/profile_card_diagnose_guide/)
  })
})

describe('A157 consent + display', () => {
  it('confirming adds only (new items, a plan only where none is set), never removes', () => {
    const cur = [{ label: 'Claude', subscribed: false, plan: null }, { label: 'Cursor', subscribed: true, plan: 'Pro' }]
    const r = aiListChanges(cur, [{ label: 'claude', subscribed: true, plan: 'Max' }, { label: 'Perplexity', subscribed: false }, { label: 'Cursor', subscribed: true, plan: 'Ultra' }])
    expect(r.added.map((x) => x.label)).toEqual(['Perplexity'])
    expect(r.planned.map((x) => x.label)).toEqual(['claude'])
  })
  it('owner card carries the pending draft and the result source; a survey row has no agent bits', () => {
    const c = parseOwnerCard({
      memberId: 'm', key: 'k',
      archetype: { primary: 'builder', scores: {}, source: 'web', agentName: 'x', evidence: ['leak'] },
      diagnosis: { primary: 'grower', scores: { grower: 8 }, evidence: ['a', 'b', 'c'], items: [{ label: 'Claude', subscribed: true }], confidence: 'high', agentName: 'Grok Bot', createdAt: '2026-12-01T06:00:00Z' },
      settings: { showEvidence: true },
    })!
    expect(c.archetype).toMatchObject({ source: 'web', agentName: null, evidence: null })
    expect(c.diagnosis).toMatchObject({ primary: 'grower', agentName: 'Grok Bot', confidence: 'high' })
    expect(c.settings.showEvidence).toBe(true)
    const d = parseCard({ memberId: 'm', key: 'k', archetype: { primary: 'builder', scores: {}, source: 'diagnosis', agentName: 'Grok Bot', evidence: null } })!
    expect(d.archetype).toMatchObject({ source: 'diagnosis', agentName: 'Grok Bot', evidence: null })
  })
  it('the owner preview hides evidence unless it is public; the public card gets it only through SQL card__arch', () => {
    expect(read('src/app/(app)/me/card/card-owner.tsx')).toMatch(/!card\.settings\.showEvidence\s*\? \{ \.\.\.card, archetype: \{ \.\.\.a, evidence: null, agents: a\.agents\.map\(\(g\) => \(\{ \.\.\.g, evidence: null \}\)\) \} \}/)
    expect(read('src/lib/data/cards.ts')).toMatch(/!c\.settings\.showEvidence \? \{ \.\.\.pub\.archetype, evidence: null/)
  })
})

describe('A157 migration 0172', () => {
  const sql = read('supabase/migrations/0172_card_diagnosis.sql')
  it('drafts live in a private table; submitting never writes member_archetypes', () => {
    expect(sql).toMatch(/revoke all on table public\.member_card_diagnoses from public, anon, authenticated/)
    const submit = sql.slice(sql.indexOf('function public.mcp_card_diagnosis_submit'), sql.indexOf('function public.card_diagnosis_confirm'))
    expect(submit).not.toMatch(/member_archetypes/)
    expect(submit).toMatch(/agent_pledge_required/)
    expect(submit).not.toMatch(/agent_test/)
  })
  it('member-only confirm/discard, internals revoked, everything volatile', () => {
    expect(sql).toMatch(/revoke all on function public\.card_diagnosis_confirm\(boolean\) from public, anon;/)
    expect(sql).toMatch(/revoke all on function public\.card_diagnosis_discard\(\) from public, anon;/)
    expect(sql).toMatch(/revoke all on function public\.card__arch\(uuid, boolean\) from public, anon, authenticated/)
    for (const fn of ['mcp_card_diagnosis_submit', 'card_diagnosis_confirm', 'card_diagnosis_discard', 'card_settings_set']) {
      expect(sql).toMatch(new RegExp(`function public\\.${fn}\\([\\s\\S]*?\\) returns jsonb\\nlanguage plpgsql volatile security definer`))
    }
    expect(sql).toMatch(/'evidence', case when a\.source = 'diagnosis' and \(p_full or coalesce\(c\.show_evidence, false\)\)/)
  })
})
