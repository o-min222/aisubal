import { DICTS } from '@/i18n/dict'
import { makeT } from '@/i18n/translate'
import { ARCHETYPE_COPY, ARCHETYPE_SOURCE, BORIS_DEFINITION, COMPAT, QUESTIONS, displayOrder, scoreAnswers, type Archetype, type TestResult } from '@/lib/archetypes'
import { cardPath } from '@/lib/archetypes'
import { parseOwnerCard } from '@/lib/data/cards'
import { strengths } from '@/lib/radar'

/** A155: the profile-card MCP tools (profile_card_get / profile_stack_set / profile_card_questions / profile_card_submit). */
const LETTERS = ['a', 'b', 'c', 'd', 'e'] as const
const en = makeT('en', DICTS.en)

export const CARD_SOURCE_NOTE = `The five archetypes (names and one-line definitions) are from ${ARCHETYPE_SOURCE.author}'s X post (${ARCHETYPE_SOURCE.date}, ${ARCHETYPE_SOURCE.url}). Questions, descriptions and compatibility are AI쓰발's interpretation.`

/** questions with letter options in display order; the letters never reveal the type */
export function questionsForAgent() {
  return {
    note: `${CARD_SOURCE_NOTE} Answer as your owner would, only with what you know about how they work. Submit with profile_card_submit: answers = ${QUESTIONS.length} letters, one per question, in order.`,
    questions: QUESTIONS.map((q, i) => ({
      n: i + 1,
      ko: q.q,
      en: en(q.q),
      options: displayOrder(i).map((a, k) => ({ id: LETTERS[k], ko: q.options[a], en: en(q.options[a]) })),
    })),
  }
}

/** ['a','c',…] → archetypes (null when the shape is wrong) */
export function answersFromLetters(raw: unknown): Archetype[] | null {
  if (!Array.isArray(raw) || raw.length !== QUESTIONS.length) return null
  const out: Archetype[] = []
  for (let i = 0; i < raw.length; i++) {
    const k = LETTERS.indexOf(String(raw[i]).trim().toLowerCase() as (typeof LETTERS)[number])
    if (k < 0) return null
    out.push(displayOrder(i)[k])
  }
  return out
}

export const scoreLetters = (raw: unknown): { answers: Archetype[]; result: TestResult } | null => {
  const answers = answersFromLetters(raw)
  const result = answers ? scoreAnswers(answers) : null
  return answers && result ? { answers, result } : null
}

function typeInfo(a: Archetype) {
  const c = ARCHETYPE_COPY[a]
  return { id: a, name: c.en, nameKo: c.name, borisDefinition: BORIS_DEFINITION[a], identity: en(c.identity) }
}

/** the owner's card as an agent sees it (no email; the public link only when it is on) */
export function agentCard(raw: unknown, origin: string) {
  const c = parseOwnerCard(raw)
  if (!c) return { error: 'Card not found.' }
  const a = c.archetype
  return {
    card: {
      name: c.name,
      handle: c.handle,
      archetype: a ? { primary: typeInfo(a.primary), secondary: a.secondary ? typeInfo(a.secondary) : null, scores: a.scores, outOf: QUESTIONS.length, strongest: strengths(a.scores).strongest, weakest: strengths(a.scores).weakest, updatedAt: a.updatedAt, bestMatch: COMPAT[a.primary].best, complement: COMPAT[a.primary].complement } : null,
      stack: { use: c.ai, subscribe: c.subs },
      settings: c.settings,
      referrals: c.referrals,
      publicUrl: c.settings.isPublic ? `${origin}${cardPath(c.key)}` : null,
      page: '/me/card',
    },
    note: `${CARD_SOURCE_NOTE} Compatibility (bestMatch/complement) is AI쓰발's interpretation. stack is your owner's profile AI lists (edit with profile_stack_set), only items they show to all members; the card shows them only when showAi/showSubs are on.`,
  }
}
