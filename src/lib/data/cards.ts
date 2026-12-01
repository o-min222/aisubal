import { createAnonClient } from '@/lib/supabase/anon'
import { ARCHETYPES, cardChannel, isArchetype, scoreAnswers, type Archetype, type CardChannel, type Scores } from '@/lib/archetypes'
import { isConfidence, type CardDiagnosis, type Confidence, type DiagnosisInput } from '@/lib/card-diagnosis'
import { blendParts, type Basis, type ScorePart } from '@/lib/card-blend'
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
}
/** A158: the member's agents that can take a 진단 요청 (ready = pledge signed) */
export type CardAgents = { count: number; ready: number; names: string[] }
export type DiagnosisRequest = { requestedAt: string; expiresAt: string }
export type PublicCard = {
  memberId: string
  key: string
  handle: string | null
  name: string | null
  avatarUrl: string | null
  archetype: CardArchetype | null
  /** the profile's 활용하는 AI list (members-visible items); subscribed = 구독 중, shown only when the owner shows it */
  stack: AiListItem[]
}
export type CardSettings = { isPublic: boolean; showAi: boolean; showSubs: boolean; agentTest: boolean; showEvidence: boolean }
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
      return r && typeof r.label === 'string' && r.label ? [{ label: r.label, subscribed: r.subscribed === true }] : []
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
  }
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
  }
}

export function parseOwnerCard(v: unknown): OwnerCard | null {
  const card = parseCard(v)
  if (!card) return null
  const s = ((v as Record<string, unknown>).settings ?? {}) as Record<string, unknown>
  return {
    ...card,
    settings: { isPublic: s.isPublic === true, showAi: s.showAi !== false, showSubs: s.showSubs !== false, agentTest: s.agentTest === true, showEvidence: s.showEvidence === true },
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
  return { count: Number(a.count) || 0, ready: Number(a.ready) || 0, names: strings(a.names).slice(0, 10) }
}
function parseRequest(v: unknown): DiagnosisRequest | null {
  const r = v as Record<string, unknown> | null
  return r && typeof r.requestedAt === 'string' ? { requestedAt: r.requestedAt, expiresAt: String(r.expiresAt ?? '') } : null
}

// ---- local mock (DEV_BYPASS_AUTH) ----
type AiPart = ScorePart & { agentName: string; evidence: string[]; confidence: Confidence; at: string }
type MockCard = { settings: CardSettings; survey: (ScorePart & { at: string; source: CardSource }) | null; ai: AiPart | null; diagnosis?: CardDiagnosis | null; request?: DiagnosisRequest | null }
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
const NO_CARD = (): MockCard => ({ settings: { isPublic: false, showAi: true, showSubs: true, agentTest: false, showEvidence: false }, survey: null, ai: null })
/** the archetype the SQL would return (card__arch with p_full) */
function mockArchetype(c: MockCard): CardArchetype | null {
  const b = blendParts(c.survey, c.ai)
  if (!b) return null
  return {
    ...b,
    updatedAt: [c.survey?.at, c.ai?.at].filter(Boolean).sort().pop() ?? '',
    source: c.ai && (!c.survey || c.ai.at >= c.survey.at) ? 'diagnosis' : (c.survey?.source ?? 'web'),
    surveyScores: c.survey?.scores ?? null,
    aiScores: c.ai?.scores ?? null,
    agentName: c.ai?.agentName ?? null,
    evidence: c.ai?.evidence ?? null,
    confidence: c.ai?.confidence ?? null,
  }
}
/** dev: the signed-in dev user has one ready agent (the mock token's name) */
const MOCK_AGENTS: Record<string, CardAgents> = { 'dev-user-id': { count: 1, ready: 1, names: ['쓰발이'] } }
function mockCards(): Map<string, MockCard> {
  if (!g.__aisubalCards) {
    const builder = scoreAnswers(['builder', 'builder', 'sweeper', 'builder', 'prototyper', 'sweeper', 'builder', 'builder', 'sweeper', 'grower'])!
    g.__aisubalCards = new Map([
      ['dev-user-id', { settings: { isPublic: true, showAi: true, showSubs: true, agentTest: false, showEvidence: false }, survey: { ...builder, at: '2026-12-01T00:00:00Z', source: 'web' }, ai: null }],
      ['member-1', { settings: { isPublic: true, showAi: true, showSubs: true, agentTest: false, showEvidence: false }, survey: null, ai: null }],
    ])
  }
  return g.__aisubalCards
}
function mockCard(memberId: string): OwnerCard | null {
  const m = MOCK_MEMBERS[memberId]
  if (!m) return null
  const c = mockCards().get(memberId) ?? NO_CARD()
  if (c.request && c.request.expiresAt <= new Date().toISOString()) c.request = null
  const stack = mockCardStack(memberId)
    .filter((i) => c.settings.showAi || (i.subscribed && c.settings.showSubs))
    .map((i) => ({ label: i.label, subscribed: i.subscribed && c.settings.showSubs }))
  return { memberId, key: m.key, handle: m.handle, name: m.name, avatarUrl: null, archetype: mockArchetype(c), stack, settings: c.settings, referrals: memberId === 'dev-user-id' ? 2 : 0, channels: mockChannels(memberId), diagnosis: c.diagnosis ?? null, agents: MOCK_AGENTS[memberId] ?? { count: 0, ready: 0, names: [] }, request: c.request ?? null }
}
const mockIdByKey = (key: string) => Object.entries(MOCK_MEMBERS).find(([id, m]) => m.key === key.toLowerCase() || id === key)?.[0] ?? null

export async function getPublicCard(key: string): Promise<PublicCard | null> {
  if (isMock()) {
    const id = mockIdByKey(key)
    const c = id ? mockCard(id) : null
    if (!c || !c.settings.isPublic) return null
    const { settings: _s, referrals: _r, channels: _c, diagnosis: _d, agents: _a, request: _q, ...pub } = c
    // the public card shows a diagnosis's evidence only when the owner turned it on (same rule as SQL card__arch)
    const a = pub.archetype && !c.settings.showEvidence ? { ...pub.archetype, evidence: null, confidence: null } : pub.archetype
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
    p_public: patch.isPublic ?? null, p_show_ai: patch.showAi ?? null, p_show_subs: patch.showSubs ?? null, p_agent_test: patch.agentTest ?? null,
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
    const { items, createdAt: _c, ...rest } = d
    mockCards().set(memberId, { ...cur, diagnosis: null, request: null, ai: { ...rest, at: new Date().toISOString() } })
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

/** A158: 내 에이전트에게 진단 요청 (needs a ready agent; SQL wakes those with a webhook) */
export async function requestDiagnosis(memberId: string): Promise<OwnerCard | null> {
  if (isMock()) {
    if (!(MOCK_AGENTS[memberId]?.ready > 0)) throw new Error('card_no_agent')
    const cur = mockCards().get(memberId) ?? NO_CARD()
    const now = Date.now()
    mockCards().set(memberId, { ...cur, request: { requestedAt: new Date(now).toISOString(), expiresAt: new Date(now + 7 * 864e5).toISOString() } })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_diagnosis_request')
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

/** A158 undo: take the agent's part out of the type (the survey part, if any, is then the whole result) */
export async function removeAiPart(memberId: string): Promise<OwnerCard | null> {
  if (isMock()) {
    const cur = mockCards().get(memberId)
    if (cur) mockCards().set(memberId, { ...cur, ai: null })
    return mockCard(memberId)
  }
  const { data, error } = await (await sb()).rpc('card_ai_remove')
  if (error) throw new Error(error.message)
  return parseOwnerCard(data)
}

/** add-only: keep what is there, append new names, a suggested 'subscribed' turns the mark on (SQL stack__set_items add_only) */
function mergeMockItems(memberId: string, items: AiListItem[]) {
  const cur = mockCardStack(memberId).map((i) => ({ label: i.label, subscribed: i.subscribed }))
  for (const it of items) {
    const hit = cur.find((c) => c.label.toLowerCase() === it.label.toLowerCase())
    if (hit) hit.subscribed = hit.subscribed || it.subscribed
    else if (cur.length < 40) cur.push({ ...it })
  }
  mockSetItems(memberId, cur)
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
/** same rule as SQL mcp_card_diagnosis_submit: applied at once while the member's request is open, else a draft */
export function mockSubmitDiagnosis(memberId: string, d: DiagnosisInput, fallbackName: string): (OwnerCard & { applied: boolean; suggestedItems?: AiListItem[] }) | null {
  const cur = mockCards().get(memberId) ?? NO_CARD()
  const agentName = d.agentName ?? fallbackName
  const open = Boolean(cur.request && cur.request.expiresAt > new Date().toISOString())
  if (open) {
    mockCards().set(memberId, { ...cur, request: null, diagnosis: null, ai: { primary: d.primary, secondary: d.secondary, scores: d.scores, agentName, evidence: d.evidence, confidence: d.confidence, at: new Date().toISOString() } })
  } else {
    mockCards().set(memberId, { ...cur, diagnosis: { ...d, agentName, createdAt: new Date().toISOString() } })
  }
  const c = mockCard(memberId)
  return c && { ...c, applied: open, ...(open ? { suggestedItems: d.items } : {}) }
}
/** dev-rpc: what the owner asked of their agents */
export function mockOwnerRequests(memberId: string) {
  const r = mockCard(memberId)?.request ?? null
  return { cardDiagnosis: r }
}
export { mockSetItems, mockSetStack }
