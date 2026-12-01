import { ARCHETYPES, isArchetype, type Archetype, type Scores } from '@/lib/archetypes'
import { toolItems, type ToolItem } from '@/lib/card-tools'
import { msg } from '@/i18n/translate'

/**
 * A157: agent diagnosis, the second way to get a card result. A member's own agent (MCP) reads
 * profile_card_diagnose_guide and submits what it has seen of how its owner uses AI. The submission is a
 * pending draft until the member confirms it on /me/card. Pure module (client-safe): limits, input checks,
 * and the prompt a member copies into their agent. SQL (0172 mcp_card_diagnosis_submit) re-checks the same rules.
 */
export const DIAG = { scoreMax: 10, evidenceMin: 3, evidenceMax: 5, evidenceChars: 160, agentNameMax: 40 } as const
export const CONFIDENCES = ['low', 'mid', 'high'] as const
export type Confidence = (typeof CONFIDENCES)[number]
export const CONFIDENCE_LABEL: Record<Confidence, string> = { low: msg('확신 낮음'), mid: msg('확신 보통'), high: msg('확신 높음') }
export const isConfidence = (v: unknown): v is Confidence => typeof v === 'string' && (CONFIDENCES as readonly string[]).includes(v)

export type DiagnosisInput = {
  scores: Scores
  primary: Archetype
  secondary: Archetype | null
  evidence: string[]
  items: ToolItem[]
  confidence: Confidence
  agentName: string | null
}
/** a submitted draft as the member sees it on /me/card */
export type CardDiagnosis = Omit<DiagnosisInput, 'agentName'> & { agentName: string; createdAt: string }

/** evidence is a summary of behaviour: no emails, links, phone numbers or @handles (privacy backstop; the guide asks for no names either) */
const PRIVATE_BITS = /[\w.+-]+@[\w-]+\.[a-z]{2,}|https?:\/\/|\bwww\.|\b\d{2,4}[-.\s]\d{3,4}[-.\s]\d{4}\b|(^|\s)@[a-z0-9_]{2,}/i
export const hasPrivateBits = (s: string) => PRIVATE_BITS.test(s)

/** agent input → a draft, or an error message the agent can act on */
export function parseDiagnosisInput(args: Record<string, unknown>): { ok: DiagnosisInput } | { error: string } {
  const raw = args.scores as Record<string, unknown> | null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'scores must be an object with all five types: {"prototyper":0-10,"builder":0-10,"sweeper":0-10,"grower":0-10,"maintainer":0-10}.' }
  const scores = {} as Scores
  for (const a of ARCHETYPES) {
    const n = raw[a]
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > DIAG.scoreMax) return { error: `scores.${a} must be a whole number 0-${DIAG.scoreMax}.` }
    scores[a] = n
  }
  const max = Math.max(...ARCHETYPES.map((a) => scores[a]))
  if (!isArchetype(args.primary)) return { error: `primary must be one of ${ARCHETYPES.join(', ')}.` }
  if (scores[args.primary] !== max) return { error: `primary must be a type with the highest score (${max}). Raise its score or pick that type.` }
  const secondary = args.secondary == null || args.secondary === '' ? null : args.secondary
  if (secondary !== null && (!isArchetype(secondary) || secondary === args.primary)) return { error: 'secondary must be a different type from primary, or omitted.' }
  if (!Array.isArray(args.evidence)) return { error: `evidence must be ${DIAG.evidenceMin}-${DIAG.evidenceMax} short bullets (strings).` }
  const evidence = args.evidence.map((e) => (typeof e === 'string' ? e.replace(/\s+/g, ' ').trim() : ''))
  if (evidence.length < DIAG.evidenceMin || evidence.length > DIAG.evidenceMax) return { error: `evidence must be ${DIAG.evidenceMin}-${DIAG.evidenceMax} bullets.` }
  if (evidence.some((e) => !e || e.length > DIAG.evidenceChars)) return { error: `each evidence bullet must be 1-${DIAG.evidenceChars} characters.` }
  if (evidence.some(hasPrivateBits)) return { error: 'evidence must summarize behaviour only: remove emails, links, phone numbers and @handles (and any names of other people).' }
  if (new Set(evidence.map((e) => e.toLowerCase())).size !== evidence.length) return { error: 'evidence bullets must be different from each other.' }
  const items = args.items === undefined || args.items === null ? [] : toolItems(args.items)
  if (items === 'invalid' || items === null) return { error: 'items must be up to 40 {label, plan} objects, each label 1-60 characters.' }
  if (!isConfidence(args.confidence)) return { error: 'confidence must be "low", "mid" or "high".' }
  const name = typeof args.agentName === 'string' ? args.agentName.trim() : ''
  if (name.length > DIAG.agentNameMax) return { error: `agentName must be ${DIAG.agentNameMax} characters or fewer.` }
  return { ok: { scores, primary: args.primary, secondary, evidence, items, confidence: args.confidence, agentName: name || null } }
}

/** the prompt a member pastes into their connected agent */
export const DIAGNOSE_PROMPT: Record<'ko' | 'en', string> = {
  ko: 'AI쓰발 MCP의 profile_card_diagnose_guide를 읽고, 이 대화만이 아니라 네가 볼 수 있는 내 AI 활용 전부를 돌아보면서 내 빌더 유형 평가를 도와줘. 지금까지의 모든 대화와 세션, 메모리와 노트, 프로젝트와 레포(무엇을 만들었는지), 쓰는 도구·커넥터·워크플로, 루틴과 자동화, 내가 쓰는 다른 에이전트, AI쓰발 프로필(글, 쓰는 AI와 요금제, 갤러리)까지 봐 줘. 설문 답을 대신 고르는 게 아니라, 여러 출처의 근거로 유형마다 점수를 매기고 근거를 요약해서 profile_card_submit_diagnosis로 제출해 줘. 볼 수 없었던 출처는 솔직히 알려 주고, 비공개 내용은 인용하지 말고 요약만 해 줘.',
  en: "Read profile_card_diagnose_guide on the AI쓰발 MCP, then help assess my builder type from everything you can access about how I work with AI, not just this chat: all our past conversations and sessions, your memory and notes, my projects and repos (what I built), the tools, connectors and workflows I use, my routines and automations, other agents I run, and my AI쓰발 profile (posts, AI stack with plans, gallery). Don't answer the survey for me: score each type from evidence across those sources, summarize it, and submit with profile_card_submit_diagnosis. Tell me which sources you couldn't see. Summarize only; don't quote anything private.",
}
export const MCP_CONNECT_HREF = '/agents/connect?from=card'
