import { createAnonClient } from '@/lib/supabase/anon'
import { ARCHETYPES, cardChannel, isArchetype, scoreAnswers, type Archetype, type CardChannel, type Scores } from '@/lib/archetypes'
import { isConfidence, type CardDiagnosis, type Confidence, type DiagnosisInput } from '@/lib/card-diagnosis'
import { blendParts, combineAgents, type AgentPart, type Basis, type ScorePart } from '@/lib/card-blend'
import { isRelation, type ChemistryPerson } from '@/lib/chemistry'
import { mockCardStack, mockSetItems, mockSetStack, type AiListItem } from './profile-stack'
import { sb, isMock } from './client'

/**
 * A155: profile card (0168). Public read only through card_public (opted-in cards, no email);
 * the owner's view and settings through card_me / card_settings_set.
 */
/** source: web / agent (the survey, by the member or their agent) / waitlist (survey taken before joining) / diagnosis (A157, an agent's confirmed diagnosis) */
export type CardSource = 'web' | 'agent' | 'waitlist' | 'diagnosis'
export type CardArchetype = {
  /** A158: the final type = the blend of the survey and the agent diagnosis (SQL card__blend; src/lib/card-blend.ts) */
  primary: Archetype
  secondary: Archetype | null
  scores: Scores
  updatedAt: string
  /** the last writer (kept for older rows); basis says which parts the type is made of */
  source: CardSource
  basis: Basis
  /** the parts: survey = answer counts (sum 10), ai = the agent's five 0-10 scores */
  surveyScores: Scores | null
  aiScores: Scores | null
  /** with an AI part: which agent made it */
  agentName: string | null
  /** with an AI part: the owner always gets these; a public card only when the owner shows them */
  evidence: string[] | null
  confidence: Confidence | null
  /** A162: every agent's latest diagnosis (newest first); the AI part is their average */
  agents: AgentDiagnosis[]
}
/** A162: one agent's diagnosis as the card shows it (evidence/confidence: owner, or public when shown) */
export type AgentDiagnosis = { key: string; name: string; primary: Archetype; secondary: Archetype | null; scores: Scores; at: string; evidence: string[] | null; confidence: Confidence | null }
/** A158/A162: the member's agents that can take a request (ready = pledge signed); list = the ready ones for the picker */
export type CardAgentRef = { id: string; name: string; diagnosedAt: string | null }
export type CardAgents = { count: number; ready: number; names: string[]; list: CardAgentRef[] }
/** tokenIds = the agents asked (null = all ready agents) */
export type DiagnosisRequest = { requestedAt: string; expiresAt: string; tokenIds: string[] | null }
export type PublicCard = {
  memberId: string
  key: string
  handle: string | null
  name: string | null
  avatarUrl: string | null
  archetype: CardArchetype | null
  /** the profile's 활용하는 AI list (members-visible items); subscribed = 구독 중, shown only when the owner shows it */
  stack: AiListItem[]
  /** A162 (t437u): connections with a type and a public card (SQL card__chemistry); label/reason: src/lib/chemistry.ts */
  chemistry: ChemistryPerson[]
}
/** t440u: the AI list and plans always show (no showAi / showSubs any more) */
export type CardSettings = { isPublic: boolean; agentTest: boolean; showEvidence: boolean }
export type ChannelStat = { channel: CardChannel; visits: number; signups: number }
export type OwnerCard = PublicCard & { settings: CardSettings; referrals: number; channels: ChannelStat[]; diagnosis: CardDiagnosis | null; agents: CardAgents; request: DiagnosisRequest | null }

function parseChannels(v: unknown): ChannelStat[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    const r = x as Record<string, unknown> | null
    const channel = cardChannel(r?.channel)
    return channel ? [{ channel, visits: Number(r?.visits) || 0, signups: Number(r?.signups) || 0 }] : []
  })
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
/** 0171 'stack' items; an older row shape (ai / subs label lists) still parses */
function parseStack(c: Record<string, unknown>): AiListItem[] {
  if (Array.isArray(c.stack)) {
    return c.stack.flatMap((x) => {
      const r = x as Record<string, unknown> | null
      return r && typeof r.label === 'string' && r.label ? [{ label: r.label, subscribed: r.subscribed === true, plan: typeof r.plan === 'string' && r.plan ? r.plan : null }] : []
    })
  }
  const subs = strings(c.subs)
  const ai = strings(c.ai)
  const seen = new Set(ai.map((x) => x.toLowerCase()))
  return [...ai.map((label) => ({ label, subscribed: subs.some((x) => x.toLowerCase() === label.toLowerCase()) })), ...subs.filter((x) => !seen.has(x.toLowerCase())).map((label) => ({ label, subscribed: true }))]
}

const parseScores = (v: unknown): Scores => {
  const raw = (v ?? {}) as Record<string, unknown>
  return Object.fromEntries(ARCHETYPES.map((t) => [t, Number(raw[t]) || 0])) as Scores
}
const scoresOrNull = (v: unknown): Scores | null => (v && typeof v === 'object' ? parseScores(v) : null)

function parseArchetype(v: unknown): CardArchetype | null {
  const a = v as Record<string, unknown> | null
  if (!a || !isArchetype(a.primary)) return null
  const scores = parseScores(a.scores)
  const source: CardSource = a.source === 'agent' || a.source === 'waitlist' || a.source === 'diagnosis' ? a.source : 'web'
  // rows from before 0173 carry no basis: a diagnosis row is the AI part, anything else the survey
  const basis: Basis = a.basis === 'survey' || a.basis === 'ai' || a.basis === 'both' ? a.basis : source === 'diagnosis' ? 'ai' : 'survey'
  const diag = basis !== 'survey'
  return {
    primary: a.primary,
    secondary: isArchetype(a.secondary) ? a.secondary : null,
    scores,
    updatedAt: String(a.updatedAt ?? ''),
    source,
    basis,
    surveyScores: scoresOrNull(a.surveyScores) ?? (basis === 'survey' ? scores : null),
    aiScores: scoresOrNull(a.aiScores) ?? (basis === 'ai' ? scores : null),
    agentName: diag && typeof a.agentName === 'string' && a.agentName ? a.agentName : null,
    evidence: diag && Array.isArray(a.evidence) ? strings(a.evidence) : null,
    confidence: diag && isConfidence(a.confidence) ? a.confidence : null,
    agents: diag ? parseAgentDiagnoses(a.agents) : [],
  }
}

function parseAgentDiagnoses(v: unknown): AgentDiagnosis[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    const d = x as Record<string, unknown> | null
    if (!d || typeof d.key !== 'string' || !isArchetype(d.primary)) return []
    return [{
      key: d.key,
      name: typeof d.name === 'string' && d.name ? d.name : 'Agent',
      primary: d.primary,
      secondary: isArchetype(d.secondary) ? d.secondary : null,
      scores: parseScores(d.scores),
      at: String(d.at ?? ''),
      evidence: Array.isArray(d.evidence) ? strings(d.evidence) : null,
      confidence: isConfidence(d.confidence) ? d.confidence : null,
    }]
  })
}

function parseChemistry(v: unknown): ChemistryPerson[] {
  if (!Array.isArray(v)) return []
  return v.flatMap((x) => {
    const r = x as Record<string, unknown> | null
    if (!r || typeof r.key !== 'string' || !isArchetype(r.primary)) return []
    return [{ key: r.key, name: typeof r.name === 'string' && r.name ? r.name : r.key, avatarUrl: typeof r.avatarUrl === 'string' && r.avatarUrl ? r.avatarUrl : null, primary: r.primary, secondary: isArchetype(r.secondary) ? r.secondary : null, relation: isRelation(r.relation) ? r.relation : 'follow' }]
  }).slice(0, 60)
}

function parseDiagnosis(v: unknown): CardDiagnosis | null {
  const d = v as Record<string, unknown> | null
  if (!d || !isArchetype(d.primary) || !isConfidence(d.confidence)) return null
  const raw = (d.scores ?? {}) as Record<string, unknown>
  return {
    primary: d.primary,
    secondary: isArchetype(d.secondary) ? d.secondary : null,
    scores: Object.fromEntries(ARCHETYPES.map((t) => [t, Number(raw[t]) || 0])) as Scores,
    evidence: strings(d.evidence),
    items: parseStack({ stack: d.items }),
    confidence: d.confidence,
    agentName: typeof d.agentName === 'string' && d.agentName ? d.agentName : 'Agent',
    createdAt: String(d.createdAt ?? ''),
  }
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
    stack: parseStack(c),
    chemistry: parseChemistry(c.chemistry),
  }
}

export function parseOwnerCard(v: unknown): OwnerCard | null {
  const card = parseCard(v)
  if (!card) return null
  const s = ((v as Record<string, unknown>).settings ?? {}) as Record<string, unknown>
  return {
    ...card,
    // t440u: the AI list and its plans are always on the card (the two switches are gone; kept in the type for older rows)
    settings: { isPublic: s.isPublic === true, agentTest: s.agentTest === true, showEvidence: s.showEvidence === true },
    referrals: Number((v as Record<string, unknown>).referrals) || 0,
    channels: parseChannels((v as Record<string, unknown>).channels),
    diagnosis: parseDiagnosis((v as Record<string, unknown>).diagnosis),
    agents: parseAgents((v as Record<string, unknown>).agents),
    // SQL names it diagnosisRequest; the local mock hands over the parsed shape (request)
    request: parseRequest((v as Record<string, unknown>).diagnosisRequest ?? (v as Record<string, unknown>).request),
  }
}

function parseAgents(v: unknown): CardAgents {
  const a = (v ?? {}) as Record<string, unknown>
  const list = Array.isArray(a.list)
    ? a.list.flatMap((x) => {
        const r = x as Record<string, unknown> | null
        return r && typeof r.id === 'string' ? [{ id: r.id, name: typeof r.name === 'string' && r.name ? r.name : 'Agent', diagnosedAt: typeof r.diagnosedAt === 'string' ? r.diagnosedAt : null }] : []
      })
    : []
  return { count: Number(a.count) || 0, ready: Number(a.ready) || 0, names: strings(a.names).slice(0, 10), list: list.slice(0, 20) }
}
function parseRequest(v: unknown): DiagnosisRequest | null {
  const r = v as Record<string, unknown> | null
  return r && typeof r.requestedAt === 'string' ? { requestedAt: r.requestedAt, expiresAt: String(r.expiresAt ?? ''), tokenIds: Array.isArray(r.tokenIds) ? strings(r.tokenIds) : null } : null
}

// ---- local mock (DEV_BYPASS_AUTH) ----
type AiPart = AgentPart & { evidence: string[]; confidence: Confidence }
type MockCard = { settings: CardSettings; survey: (ScorePart & { at: string; source: CardSource }) | null; agents: AiPart[]; diagnosis?: CardDiagnosis | null; request?: DiagnosisRequest | null }
const g = globalThis as unknown as { __aisubalCards?: Map<string, MockCard>; __aisubalCardVisits?: Map<string, number> }
const mockVisits = () => (g.__aisubalCardVisits ??= new Map([['dev-user-id:threads', 12], ['dev-user-id:x', 5], ['dev-user-id:direct', 3]]))
function mockChannels(memberId: string): ChannelStat[] {
  const signups: Partial<Record<CardChannel, number>> = memberId === 'dev-user-id' ? { threads: 1, direct: 1 } : {}
  const out = new Map<CardChannel, ChannelStat>()
  for (const [k, n] of mockVisits()) {
    const [id, ch] = k.split(':')
    const channel = cardChannel(ch)
    if (id === memberId && channel) out.set(channel, { channel, visits: n, signups: 0 })
  }
  for (const [ch, n] of Object.entries(signups) as [CardChannel, number][]) out.set(ch, { channel: ch, visits: out.get(ch)?.visits ?? 0, signups: n })
  return [...out.values()].sort((a, b) => b.visits - a.visits || b.signups - a.signups)
}
const MOCK_MEMBERS: Record<string, { key: string; handle: string | null; name: string }> = {
  'dev-user-id': { key: 'dev', handle: 'dev', name: '개발자' },
  'member-1': { key: 'member-1', handle: null, name: '김민지' },
}
const NO_CARD = (): MockCard => ({ settings: { isPublic: false, agentTest: false, showEvidence: false }, survey: null, agents: [] })
/** the archetype the SQL would return (card__arch with p_full): the agents averaged (card__ai_recompute), then the blend */
function mockArchetype(c: MockCard): CardArchetype | null {
  const agents = [...c.agents].sort((a, b) => b.at.localeCompare(a.at))
  const ai = combineAgents(agents)
  const b = blendParts(c.survey, ai)
  if (!b) return null
  const last = agents[0] ?? null
  return {
    ...b,
    updatedAt: [c.survey?.at, last?.at].filter(Boolean).sort().pop() ?? '',
    source: last && (!c.survey || last.at >= c.survey.at) ? 'diagnosis' : (c.survey?.source ?? 'web'),
    surveyScores: c.survey?.scores ?? null,
    aiScores: ai?.scores ?? null,
    agentName: last?.name ?? null,
    evidence: last?.evidence ?? null,
    confidence: last?.confidence ?? null,
    agents: agents.map((a) => ({ key: a.key, name: a.name, primary: a.primary, secondary: a.secondary, scores: a.scores, at: a.at, evidence: a.evidence, confidence: a.confidence })),
  }
}
/** dev: the signed-in dev user has two ready agents (the mock token's name + one more) */
const MOCK_AGENT_LIST: Record<string, { id: string; name: string }[]> = { 'dev-user-id': [{ id: 'dev-token-1', name: '쓰발이' }, { id: 'dev-token-2', name: 'CLI 봇' }] }
const mockAgentKey = (name: string) => `name:${name.trim().toLowerCase()}`
function mockAgents(memberId: string, c: MockCard): CardAgents {
  const list = (MOCK_AGENT_LIST[memberId] ?? []).map((a) => ({ ...a, diagnosedAt: c.agents.find((d) => d.key === mockAgentKey(a.name))?.at ?? null }))
  return { count: list.length, ready: list.length, names: list.map((a) => a.name), list }
}
/** dev: connections with a type and a public card (what SQL card__chemistry returns for the dev user) */
const MOCK_CHEMISTRY: Record<string, ChemistryPerson[]> = {
  'dev-user-id': [
    { key: 'minji', name: '김민지', avatarUrl: null, primary: 'prototyper', secondary: null, relation: 'friend' },
    { key: 'swift', name: 'Swift러버', avatarUrl: null, primary: 'grower', secondary: 'builder', relation: 'mutual' },
    { key: 'nocode', name: '노코드요정', avatarUrl: null, primary: 'builder', secondary: null, relation: 'friend' },
    { key: 'ops', name: '운영지킴이', avatarUrl: null, primary: 'maintainer', secondary: null, relation: 'follow' },
    { key: 'clean', name: '정리왕', avatarUrl: null, primary: 'sweeper', secondary: 'maintainer', relation: 'invite' },
    { key: 'proto2', name: '빠른손', avatarUrl: null, primary: 'prototyper', secondary: 'grower', relation: 'follow' },
    { key: 'grow2', name: '지표덕후', avatarUrl: null, primary: 'grower', secondary: null, relation: 'follow' },
    { key: 'build2', name: '배포요정', avatarUrl: null, primary: 'builder', secondary: 'sweeper', relation: 'invite' },
  ],
}
function mockCards(): Map<string, MockCard> {
  if (!g.__aisubalCards) {
    const builder = scoreAnswers(['builder', 'builder', 'sweeper', 'builder', 'prototyper', 'sweeper', 'builder', 'builder', 'sweeper', 'grower'])!
    g.__aisubalCards = new Map([
      ['dev-user-id', { settings: { isPublic: true, agentTest: false, showEvidence: false }, survey: { ...builder, at: '2026-12-01T00:00:00Z', source: 'web' }, agents: [] }],
      ['member-1', { settings: { isPublic: true, agentTest: false, showEvidence: false }, survey: null, agents: [] }],
    ])
  }
  return g.__aisubalCards
}
function mockCard(memberId: string): OwnerCard | null {
  const m = MOCK_MEMBERS[memberId]
  if (!m) return null
  const c = mockCards().get(memberId) ?? NO_CARD()
  if (c.request && c.request.expiresAt <= new Date().toISOString()) c.request = null
  // t440u: always the AI list with plans
  const stack = mockCardStack(memberId).map((i) => ({ label: i.label, subscribed: i.subscribed, plan: i.plan ?? null }))
  return { memberId, key: m.key, handle: m.handle, name: m.name, avatarUrl: null, archetype: mockArchetype(c), stack, chemistry: MOCK_CHEMISTRY[memberId] ?? [], settings: c.settings, referrals: memberId === 'dev-user-id' ? 2 : 0, channels: mockChannels(memberId), diagnosis: c.diagnosis ?? null, agents: mockAgents(memberId, c), request: c.request ?? null }
}
const mockIdByKey = (key: string) => Object.entries(MOCK_MEMBERS).find(([id, m]) => m.key === key.toLowerCase() || id === key)?.[0] ?? null

export async function getPublicCard(key: string): Promise<PublicCard | null> {
  if (isMock()) {
    const id = mockIdByKey(key)
    const c = id ? mockCard(id) : null
    if (!c || !c.settings.isPublic) return null
    const { settings: _s, referrals: _r, channels: _c, diagnosis: _d, agents: _a, request: _q, ...pub } = c
    // the public card shows a diagnosis's evidence only when the owner turned it on (same rule as SQL card__arch)
    const a = pub.archetype && !c.settings.showEvidence ? { ...pub.archetype, evidence: null, confidence: null, agents: pub.archetype.agents.map((x) => ({ ...x, evidence: null, confidence: null })) } : pub.archetype
    return { ...pub, archetype: a }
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
    const cur = mockCards().get(memberId) ?? NO_CARD()
    mockCards().set(memberId, { ...cur, settings: { ...cur.settings, ...patch } })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_settings_set', {
    p_public: patch.isPublic ?? null, p_show_ai: null, p_show_subs: null, p_agent_test: patch.agentTest ?? null,
    p_show_evidence: patch.showEvidence ?? null,
  })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** answers are scored here and re-checked in SQL (card__save_result) */
export async function saveCardResult(memberId: string, answers: Archetype[]): Promise<OwnerCard | null> {
  const r = scoreAnswers(answers)
  if (!r) throw new Error('card_invalid_answers')
  if (isMock()) {
    const cur = mockCards().get(memberId) ?? NO_CARD()
    mockCards().set(memberId, { ...cur, survey: { ...r, at: new Date().toISOString(), source: 'web' } })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_result_save', { p_answers: answers, p_primary: r.primary, p_secondary: r.secondary })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** the survey's tools answer → my profile 활용하는 AI list (one list, per-item 구독; kept names keep their settings) */
export async function setMyAiList(memberId: string, items: AiListItem[]): Promise<OwnerCard | null> {
  if (isMock()) {
    mockSetItems(memberId, items)
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('profile_stack_items_set', { p_items: items })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** after joining: a survey taken signed-out with the same email (waitlist) becomes my result + AI lists */
export async function claimWaitlistQuiz(memberId: string): Promise<OwnerCard | null> {
  if (isMock()) return mockCard(memberId)
  const { data, error } = await (await sb()).rpc('card_claim_waitlist')
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** one view of a public card (the caller skips crawlers; SQL skips the owner and private cards) */
export async function recordCardVisit(key: string, channel: CardChannel | null): Promise<void> {
  if (isMock()) {
    const id = mockIdByKey(key)
    if (!id) return
    const k = `${id}:${channel && channel !== 'direct' ? channel : 'direct'}`
    mockVisits().set(k, (mockVisits().get(k) ?? 0) + 1)
    return
  }
  // through the viewer's session (anon when signed out) so the owner's own views are not counted
  await (await sb()).rpc('card_visit', { p_key: key, p_channel: channel })
}

/** A157: the member confirms their agent's pending diagnosis (applyItems = also add its suggested AI items, add-only) */
export async function confirmDiagnosis(memberId: string, applyItems: boolean): Promise<OwnerCard | null> {
  if (isMock()) {
    const cur = mockCards().get(memberId)
    const d = cur?.diagnosis
    if (!cur || !d) throw new Error('card_no_diagnosis')
    const { items, createdAt: _c, agentName, ...rest } = d
    const key = mockAgentKey(agentName)
    mockCards().set(memberId, { ...cur, diagnosis: null, agents: [...cur.agents.filter((a) => a.key !== key), { ...rest, key, name: agentName, at: new Date().toISOString() }] })
    if (applyItems && items.length) mergeMockItems(memberId, items)
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_diagnosis_confirm', { p_apply_items: applyItems })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

export async function discardDiagnosis(memberId: string): Promise<OwnerCard | null> {
  if (isMock()) {
    const cur = mockCards().get(memberId)
    if (cur) mockCards().set(memberId, { ...cur, diagnosis: null })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_diagnosis_discard')
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** A158/A162: 내 에이전트에게 요청 — all ready agents (null) or the picked ones (SQL wakes those with a webhook) */
export async function requestDiagnosis(memberId: string, tokenIds: string[] | null = null): Promise<OwnerCard | null> {
  if (isMock()) {
    const list = MOCK_AGENT_LIST[memberId] ?? []
    if (!list.length) throw new Error('card_no_agent')
    if (tokenIds && (!tokenIds.length || tokenIds.some((id) => !list.some((a) => a.id === id)))) throw new Error('card_bad_agents')
    const cur = mockCards().get(memberId) ?? NO_CARD()
    const now = Date.now()
    mockCards().set(memberId, { ...cur, request: { requestedAt: new Date(now).toISOString(), expiresAt: new Date(now + 7 * 864e5).toISOString(), tokenIds } })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_diagnosis_request', { p_tokens: tokenIds })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

export async function cancelDiagnosisRequest(memberId: string): Promise<OwnerCard | null> {
  if (isMock()) {
    const cur = mockCards().get(memberId)
    if (cur) mockCards().set(memberId, { ...cur, request: null })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_diagnosis_request_cancel')
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** A158/A162 undo: take one agent's diagnosis out (agentKey null = all of them); the survey part stays */
export async function removeAiPart(memberId: string, agentKey: string | null = null): Promise<OwnerCard | null> {
  if (isMock()) {
    const cur = mockCards().get(memberId)
    if (cur) mockCards().set(memberId, { ...cur, agents: agentKey ? cur.agents.filter((a) => a.key !== agentKey) : [] })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_ai_remove', { p_agent: agentKey })
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** add-only: keep what is there, append new names, a suggested plan fills an empty slot (SQL stack__set_items add_only) */
function mergeMockItems(memberId: string, items: AiListItem[]) {
  mockSetItems(memberId, items, true)
}

/** dev-rpc (MCP mock) helpers */
export const mockCardFor = mockCard
export function mockAgentSaveResult(memberId: string, answers: Archetype[]): OwnerCard | null {
  const c = mockCards().get(memberId)
  if (!c?.settings.agentTest) throw new Error('card_agent_test_off')
  const r = scoreAnswers(answers)
  if (!r) throw new Error('card_invalid_answers')
  mockCards().set(memberId, { ...c, survey: { ...r, at: new Date().toISOString(), source: 'agent' } })
  return mockCard(memberId)
}
/** dev: which mock agent (token) an agentName stands for, so a local run can act as either of the two agents */
export const mockAgentIdByName = (memberId: string, name: string | null | undefined) => (MOCK_AGENT_LIST[memberId] ?? []).find((a) => a.name === name)?.id
/** same rule as SQL mcp_card_diagnosis_submit: applied at once when the owner asked this agent, else the draft */
export function mockSubmitDiagnosis(memberId: string, d: DiagnosisInput, fallbackName: string, tokenId = 'dev-token-1'): (OwnerCard & { applied: boolean; suggestedItems?: AiListItem[] }) | null {
  const cur = mockCards().get(memberId) ?? NO_CARD()
  const agentName = d.agentName ?? fallbackName
  const tokenName = (MOCK_AGENT_LIST[memberId] ?? []).find((a) => a.id === tokenId)?.name ?? agentName
  const key = mockAgentKey(tokenName)
  const asked = mockAsked(cur, key, tokenId)
  if (asked) {
    const agents = [...cur.agents.filter((a) => a.key !== key), { primary: d.primary, secondary: d.secondary, scores: d.scores, key, name: agentName, evidence: d.evidence, confidence: d.confidence, at: new Date().toISOString() }]
    const next = { ...cur, agents, diagnosis: null }
    // the request closes once every asked agent has answered
    const targets = (MOCK_AGENT_LIST[memberId] ?? []).filter((a) => !cur.request?.tokenIds || cur.request.tokenIds.includes(a.id))
    if (targets.every((a) => !mockAsked(next, mockAgentKey(a.name), a.id))) next.request = null
    mockCards().set(memberId, next)
  } else {
    mockCards().set(memberId, { ...cur, diagnosis: { ...d, agentName, createdAt: new Date().toISOString() } })
  }
  const c = mockCard(memberId)
  return c && { ...c, applied: asked, ...(asked ? { suggestedItems: d.items } : {}) }
}
function mockAsked(c: MockCard, key: string, tokenId: string): boolean {
  const r = c.request
  if (!r || r.expiresAt <= new Date().toISOString()) return false
  if (r.tokenIds && !r.tokenIds.includes(tokenId)) return false
  return !c.agents.some((a) => a.key === key && a.at >= r.requestedAt)
}
/** dev-rpc: what the owner asked of their agents */
export function mockOwnerRequests(memberId: string, tokenId = 'dev-token-1') {
  const c = mockCards().get(memberId)
  const name = (MOCK_AGENT_LIST[memberId] ?? []).find((x) => x.id === tokenId)?.name ?? ''
  const r = c && mockAsked(c, mockAgentKey(name), tokenId) ? c.request! : null
  return { cardDiagnosis: r && { requestedAt: r.requestedAt, expiresAt: r.expiresAt } }
}
export { mockSetItems, mockSetStack }

/** t444u: what the AI 유형 검사 entry popup needs: does the member have a type yet, and is it snoozed (0176) */
export type CardPromoState = { hasResult: boolean; snoozedUntil: string | null }
const mockPromoSnooze: Map<string, string> = ((globalThis as { __promoSnooze?: Map<string, string> }).__promoSnooze ??= new Map())
export const parsePromoState = (v: unknown): CardPromoState | null => {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  return { hasResult: o.hasResult === true, snoozedUntil: typeof o.snoozedUntil === 'string' ? o.snoozedUntil : null }
}
export async function getCardPromoState(memberId: string): Promise<CardPromoState | null> {
  if (isMock()) return { hasResult: Boolean(mockCard(memberId)?.archetype), snoozedUntil: mockPromoSnooze.get(memberId) ?? null }
  const { data, error } = await (await sb()).rpc('card_promo_state')
  if (error) throw new Error(error.message)
  return parsePromoState(data)
}
export async function snoozeCardPromo(memberId: string, days = 7): Promise<CardPromoState | null> {
  if (isMock()) {
    mockPromoSnooze.set(memberId, new Date(Date.now() + days * 86_400_000).toISOString())
    return getCardPromoState(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_promo_snooze', { p_days: days })
  if (error) throw new Error(error.message)
  return parsePromoState(data)
}
