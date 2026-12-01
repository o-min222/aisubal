import { msg } from '@/i18n/translate'
import { ARCHETYPES, type Archetype, type Scores } from '@/lib/archetypes'

/**
 * A158: the final type from both sources (mirrors SQL card__blend in 0173; the database is the authority, this is
 * for the local mock, previews and tests). Each score set becomes shares of 10 points (the survey's answer counts
 * already add up to 10; an agent's five 0-10 scores are scaled to 10), 50/50 when both exist, otherwise the one there
 * is. With one source its own primary/secondary stand; with both, the primary is the highest blended score (ties:
 * the AI score, then the survey score, then the type order) and the secondary is the next one above an even share.
 */
export type Basis = 'survey' | 'ai' | 'both'
export type ScorePart = { scores: Scores; primary: Archetype; secondary: Archetype | null }
export type Blend = { primary: Archetype; secondary: Archetype | null; scores: Scores; basis: Basis }

const EVEN_SHARE = 2

const total = (s: Scores | null | undefined) => (s ? ARCHETYPES.reduce((n, a) => n + (s[a] ?? 0), 0) : 0)
const round1 = (x: number) => Math.round(x * 10 + 1e-9) / 10

/** a score set as shares of 10 points (null when empty) */
export function toShares(s: Scores | null | undefined): Scores | null {
  const t = total(s)
  if (!s || t <= 0) return null
  return Object.fromEntries(ARCHETYPES.map((a) => [a, round1((10 * (s[a] ?? 0)) / t)])) as Scores
}

export function blendParts(survey: ScorePart | null, ai: ScorePart | null): Blend | null {
  const ts = total(survey?.scores)
  const ta = total(ai?.scores)
  const s = survey && ts > 0 ? survey : null
  const a = ai && ta > 0 ? ai : null
  if (!s && !a) return null
  const ws = !s ? 0 : !a ? 1 : 0.5
  const wa = 1 - ws
  const scores = Object.fromEntries(
    ARCHETYPES.map((t) => [t, round1(10 * (ws * (s ? (s.scores[t] ?? 0) / ts : 0) + wa * (a ? (a.scores[t] ?? 0) / ta : 0)))]),
  ) as Scores
  if (!a) return { primary: s!.primary, secondary: s!.secondary, scores, basis: 'survey' }
  if (!s) return { primary: a.primary, secondary: a.secondary, scores, basis: 'ai' }
  const ranked = [...ARCHETYPES].sort((x, y) => scores[y] - scores[x] || (a.scores[y] ?? 0) - (a.scores[x] ?? 0) || (s.scores[y] ?? 0) - (s.scores[x] ?? 0) || ARCHETYPES.indexOf(x) - ARCHETYPES.indexOf(y))
  const second = ranked.slice(1).find((t) => scores[t] > EVEN_SHARE) ?? null
  return { primary: ranked[0], secondary: second, scores, basis: 'both' }
}

/** how a card says where its type came from (never "incomplete": the survey alone is a full result) */
export const BASIS_LABEL: Record<Basis, string> = {
  survey: msg('설문 결과'),
  ai: msg('에이전트 진단 결과'),
  both: msg('설문 + 에이전트 진단 종합'),
}

/** A162: one agent's latest diagnosis (SQL member_card_agent_diagnoses) */
export type AgentPart = ScorePart & { key: string; name: string; at: string }

/**
 * A162 (t438u): several agents → one AI part, mirroring SQL card__ai_recompute. Each type's score is the average
 * across agents (1 decimal). One agent: its own primary/secondary. Several: the highest average (ties: how many
 * agents picked it as primary, then the type order); secondary = the next one with an average of at least 5.
 */
export function combineAgents(agents: readonly AgentPart[]): ScorePart | null {
  if (agents.length === 0) return null
  const scores = Object.fromEntries(ARCHETYPES.map((t) => [t, round1(agents.reduce((n, a) => n + (a.scores[t] ?? 0), 0) / agents.length)])) as Scores
  if (agents.length === 1) return { scores, primary: agents[0].primary, secondary: agents[0].secondary }
  const picks = (t: Archetype) => agents.filter((a) => a.primary === t).length
  const ranked = [...ARCHETYPES].sort((x, y) => scores[y] - scores[x] || picks(y) - picks(x) || ARCHETYPES.indexOf(x) - ARCHETYPES.indexOf(y))
  const secondary = ranked.slice(1).find((t) => scores[t] >= 5) ?? null
  return { scores, primary: ranked[0], secondary }
}
