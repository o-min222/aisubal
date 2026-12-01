import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { AI_PLANS, FREE, PAID, legacyPlanLabels, normalizePlanItem, planOptions, planText, splitPlanLabel, cleanPlan } from '@/lib/ai-plans'
import { diagnoseGuide } from '@/lib/card-agent'
import { DIAGNOSE_PROMPT } from '@/lib/card-diagnosis'

const src = (p: string) => readFileSync(p, 'utf8')

describe('A160 plan registry', () => {
  it('one registry with free first, current plans, then legacy names', () => {
    expect(planOptions('Claude')).toEqual([FREE, 'Pro', 'Max', 'Ultra', 'Max 5x', 'Max 20x'])
    expect(planOptions('chatgpt').slice(0, 3)).toEqual([FREE, 'Go', 'Plus'])
    expect(planOptions('Some New AI')).toEqual([FREE, PAID])
    for (const v of AI_PLANS) expect(new Set(v.plans).size).toBe(v.plans.length)
  })
  it('plan-as-label splits into vendor + plan; plain names do not', () => {
    expect(splitPlanLabel('Claude Max')).toEqual({ label: 'Claude', plan: 'Max' })
    expect(splitPlanLabel('ChatGPT Plus')).toEqual({ label: 'ChatGPT', plan: 'Plus' })
    expect(splitPlanLabel('SuperGrok')).toEqual({ label: 'Grok', plan: 'SuperGrok' })
    expect(splitPlanLabel('Claude Code')).toBe(null)
    expect(splitPlanLabel('Pro')).toBe(null)
  })
  it('plan wins over the legacy flag; subscribed is derived', () => {
    expect(normalizePlanItem({ label: 'Claude', plan: 'Max' })).toEqual({ label: 'Claude', plan: 'Max', subscribed: true })
    expect(normalizePlanItem({ label: 'Gemini', plan: '무료', subscribed: true })).toEqual({ label: 'Gemini', plan: FREE, subscribed: false })
    expect(normalizePlanItem({ label: 'Grok', subscribed: true })).toEqual({ label: 'Grok', plan: PAID, subscribed: true })
    expect(normalizePlanItem({ label: 'Cursor' })).toEqual({ label: 'Cursor', plan: null, subscribed: false })
    expect(cleanPlan('x'.repeat(31))).toHaveLength(30)
    const t = (s: string) => s
    expect([planText(FREE, t), planText(PAID, t), planText('Plus', t), planText(null, t)]).toEqual(['무료', '유료', 'Plus', null])
  })
  it('the 0174 backfill uses the same legacy map as the app', () => {
    const sql = src('supabase/migrations/0174_ai_plans.sql')
    const rows = legacyPlanLabels()
    expect(rows.length).toBeGreaterThan(20)
    for (const [label, vendor, plan] of rows) expect(sql).toContain(`('${label.replace(/'/g, "''")}', '${vendor}', '${plan}')`)
  })
})

describe('A160 copy: the agent assesses from sessions, it never takes the test', () => {
  it('UI and prompt copy has no "대신 테스트/대신 응답"', () => {
    for (const f of ['src/app/(app)/me/card/card-owner.tsx', 'src/components/card/agent-diagnose.tsx', 'src/lib/fun-tests.ts', 'src/lib/card-diagnosis.ts', 'src/lib/card-agent.ts', 'src/lib/mcp/tools.ts', 'src/app/tests/page.tsx']) {
      const s = src(f)
      expect(s, f).not.toMatch(/테스트를 대신|대신 (테스트|응답|답)|(?<!don't )take (the|it|this) (test|survey) for/i)
    }
    expect(DIAGNOSE_PROMPT.ko).toMatch(/세션/)
  })
  it('the guide asks for a session review and cited evidence', () => {
    const g = diagnoseGuide({ error: 'Card not found.' })
    expect(g.steps.join(' ')).toMatch(/session history/)
    expect(g.steps.join(' ')).toMatch(/Cite the evidence/)
  })
})

describe('A160 내가 쓰는 것: cards drag directly, no reorder mode', () => {
  it('no 순서 바꾸기 button; items are sortable with touch and keyboard hints', () => {
    const s = src('src/components/profile/my-tools-list.tsx')
    expect(s).not.toMatch(/<T>순서 바꾸기|setSorting|\bsorting\b/)
    expect(s).toMatch(/useDragSort/)
    expect(s).toMatch(/aria-keyshortcuts/)
    expect(s).toMatch(/wasDrag/)
  })
})

describe('A160 tools step = the profile model (t435u)', () => {
  it('one picker component, no plan chip list or 구독 toggles, prefill normalized', () => {
    const s = src('src/components/card/archetype-test.tsx')
    expect(s).toMatch(/<PlanPicker /)
    expect(src('src/components/profile/profile-card-editor.tsx')).toMatch(/<PlanPicker/)
    expect(s).not.toMatch(/PLAN_PICKS|구독 중인 플랜|SUB_SUGGESTIONS|>구독</)
    expect(s).toMatch(/planList\(prefill\)/)
  })
})
