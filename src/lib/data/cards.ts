import { createAnonClient } from '@/lib/supabase/anon'
import { ARCHETYPES, isArchetype, scoreAnswers, type Archetype, type Scores } from '@/lib/archetypes'
import { mockCardStack, mockSetStack } from './profile-stack'
import { sb, isMock } from './client'

/**
 * A155: profile card (0168). Public read only through card_public (opted-in cards, no email);
 * the owner's view and settings through card_me / card_settings_set.
 */
export type CardArchetype = { primary: Archetype; secondary: Archetype | null; scores: Scores; updatedAt: string }
export type PublicCard = {
  memberId: string
  key: string
  handle: string | null
  name: string | null
  avatarUrl: string | null
  archetype: CardArchetype | null
  /** 사용 (활용하는 AI) */
  ai: string[]
  /** 구독 */
  subs: string[]
}
export type CardSettings = { isPublic: boolean; showAi: boolean; showSubs: boolean; agentTest: boolean }
export type OwnerCard = PublicCard & { settings: CardSettings; referrals: number }

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function parseArchetype(v: unknown): CardArchetype | null {
  const a = v as Record<string, unknown> | null
  if (!a || !isArchetype(a.primary)) return null
  const raw = (a.scores ?? {}) as Record<string, unknown>
  const scores = Object.fromEntries(ARCHETYPES.map((t) => [t, Number(raw[t]) || 0])) as Scores
  return { primary: a.primary, secondary: isArchetype(a.secondary) ? a.secondary : null, scores, updatedAt: String(a.updatedAt ?? '') }
}

export function parseCard(v: unknown): PublicCard | null {
  const c = v as Record<string, unknown> | null
  if (!c || typeof c.memberId !== 'string' || typeof c.key !== 'string') return null
  return {
    memberId: c.memberId,
    key: c.key,
    handle: typeof c.handle === 'string' ? c.handle : null,
    name: typeof c.name === 'string' && c.name ? c.name : null,
    avatarUrl: typeof c.avatarUrl === 'string' && c.avatarUrl ? c.avatarUrl : null,
    archetype: parseArchetype(c.archetype),
    ai: strings(c.ai),
    subs: strings(c.subs),
  }
}

export function parseOwnerCard(v: unknown): OwnerCard | null {
  const card = parseCard(v)
  if (!card) return null
  const s = ((v as Record<string, unknown>).settings ?? {}) as Record<string, unknown>
  return {
    ...card,
    settings: { isPublic: s.isPublic === true, showAi: s.showAi !== false, showSubs: s.showSubs !== false, agentTest: s.agentTest === true },
    referrals: Number((v as Record<string, unknown>).referrals) || 0,
  }
}

// ---- local mock (DEV_BYPASS_AUTH) ----
type MockCard = { settings: CardSettings; archetype: CardArchetype | null }
const g = globalThis as unknown as { __aisubalCards?: Map<string, MockCard> }
const MOCK_MEMBERS: Record<string, { key: string; handle: string | null; name: string }> = {
  'dev-user-id': { key: 'dev', handle: 'dev', name: '개발자' },
  'member-1': { key: 'member-1', handle: null, name: '김민지' },
}
function mockCards(): Map<string, MockCard> {
  if (!g.__aisubalCards) {
    const builder = scoreAnswers(['builder', 'builder', 'sweeper', 'builder', 'prototyper', 'sweeper', 'builder', 'builder', 'sweeper', 'grower'])!
    g.__aisubalCards = new Map([
      ['dev-user-id', { settings: { isPublic: true, showAi: true, showSubs: true, agentTest: false }, archetype: { ...builder, updatedAt: '2026-12-01T00:00:00Z' } }],
      ['member-1', { settings: { isPublic: true, showAi: true, showSubs: true, agentTest: false }, archetype: null }],
    ])
  }
  return g.__aisubalCards
}
function mockCard(memberId: string): OwnerCard | null {
  const m = MOCK_MEMBERS[memberId]
  if (!m) return null
  const c = mockCards().get(memberId) ?? { settings: { isPublic: false, showAi: true, showSubs: true, agentTest: false }, archetype: null }
  const st = mockCardStack(memberId)
  return { memberId, key: m.key, handle: m.handle, name: m.name, avatarUrl: null, archetype: c.archetype, ai: c.settings.showAi ? st.ai : [], subs: c.settings.showSubs ? st.subs : [], settings: c.settings, referrals: memberId === 'dev-user-id' ? 2 : 0 }
}
const mockIdByKey = (key: string) => Object.entries(MOCK_MEMBERS).find(([id, m]) => m.key === key.toLowerCase() || id === key)?.[0] ?? null

export async function getPublicCard(key: string): Promise<PublicCard | null> {
  if (isMock()) {
    const id = mockIdByKey(key)
    const c = id ? mockCard(id) : null
    if (!c || !c.settings.isPublic) return null
    const { settings: _s, referrals: _r, ...pub } = c
    return pub
  }
  const { data, error } = await createAnonClient().rpc('card_public', { p_key: key })
  if (error || !data) return null
  return parseCard(data)
}

export async function getMyCard(memberId: string): Promise<OwnerCard | null> {
  if (isMock()) return mockCard(memberId)
  const { data, error } = await (await sb()).rpc('card_me')
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

export async function setCardSettings(memberId: string, patch: Partial<CardSettings>): Promise<OwnerCard | null> {
  if (isMock()) {
    const cur = mockCards().get(memberId) ?? { settings: { isPublic: false, showAi: true, showSubs: true, agentTest: false }, archetype: null }
    mockCards().set(memberId, { ...cur, settings: { ...cur.settings, ...patch } })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_settings_set', {
    p_public: patch.isPublic ?? null, p_show_ai: patch.showAi ?? null, p_show_subs: patch.showSubs ?? null, p_agent_test: patch.agentTest ?? null,
  })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** answers are scored here and re-checked in SQL (card__save_result) */
export async function saveCardResult(memberId: string, answers: Archetype[]): Promise<OwnerCard | null> {
  const r = scoreAnswers(answers)
  if (!r) throw new Error('card_invalid_answers')
  if (isMock()) {
    const cur = mockCards().get(memberId) ?? { settings: { isPublic: false, showAi: true, showSubs: true, agentTest: false }, archetype: null }
    mockCards().set(memberId, { ...cur, archetype: { ...r, updatedAt: new Date().toISOString() } })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_result_save', { p_answers: answers, p_primary: r.primary, p_secondary: r.secondary })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** dev-rpc (MCP mock) helpers */
export const mockCardFor = mockCard
export function mockAgentSaveResult(memberId: string, answers: Archetype[]): OwnerCard | null {
  const c = mockCards().get(memberId)
  if (!c?.settings.agentTest) throw new Error('card_agent_test_off')
  const r = scoreAnswers(answers)
  if (!r) throw new Error('card_invalid_answers')
  mockCards().set(memberId, { ...c, archetype: { ...r, updatedAt: new Date().toISOString() } })
  return mockCard(memberId)
}
export { mockSetStack }
