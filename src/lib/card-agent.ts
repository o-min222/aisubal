import { DICTS } from '@/i18n/dict'
import { makeT } from '@/i18n/translate'
import { ARCHETYPE_COPY, ARCHETYPE_SOURCE, BORIS_DEFINITION, COMPAT, QUESTION_COUNT, cardPath, type Archetype } from '@/lib/archetypes'
import { QUESTIONS, LETTERS, displayOrder } from '@/lib/archetype-quiz'
import { MASCOT } from '@/components/card/mascot'
import { parseOwnerCard } from '@/lib/data/cards'
import { AI_SUGGESTIONS, AI_LIMIT, SUB_SUGGESTIONS } from '@/lib/profile-stack'
import { strengths } from '@/lib/radar'

/** A155/A156: the profile-card MCP tools (profile_card_get / profile_stack_set / profile_card_questions / profile_card_submit). Server-only. */
const en = makeT('en', DICTS.en)

export const CARD_SOURCE_NOTE = `The five archetypes (names, one-line definitions and which product stage needs which) are from ${ARCHETYPE_SOURCE.author}'s X post (${ARCHETYPE_SOURCE.date}, ${ARCHETYPE_SOURCE.url}). Mascots, questions, descriptions and compatibility are AI쓰발's interpretation.`

/** the survey as an agent gets it: questions with letter options (the letters never reveal the type) + the tools step */
export function questionsForAgent(current?: ReturnType<typeof agentCard>) {
  const list = current && 'card' in current && current.card ? current.card.stack : null
  return {
    note: `${CARD_SOURCE_NOTE} Answer as your owner would, only with what you know about how they work. Submit with profile_card_submit: answers = ${QUESTION_COUNT} letters, one per question, in order; tools = the tools step (optional).`,
    questions: QUESTIONS.map((q, i) => ({
      n: i + 1,
      ko: q.q,
      en: en(q.q),
      options: displayOrder(i).map((a, k) => ({ id: LETTERS[k], ko: q.options[a], en: en(q.options[a]) })),
    })),
    tools: {
      ko: '요즘 어떤 AI를 쓰고 있나요? 쓰는 걸 모두 고르고, 돈을 내고 쓰는 건 구독(subscribed: true)으로 표시해요.',
      en: 'Which AI do they use these days? List everything they use; mark the ones they pay for with subscribed: true.',
      answer: `tools: [{label, subscribed}] — the whole list (max ${AI_LIMIT}); it replaces their profile 활용하는 AI list. Omit it to leave the list as it is.`,
      suggestions: { use: AI_SUGGESTIONS, plans: SUB_SUGGESTIONS },
      currentList: list,
    },
  }
}

function typeInfo(a: Archetype) {
  const c = ARCHETYPE_COPY[a]
  return { id: a, name: c.en, nameKo: c.name, borisDefinition: BORIS_DEFINITION[a], identity: en(c.identity), mascot: { name: MASCOT[a].en, nameKo: MASCOT[a].name, line: en(MASCOT[a].line) } }
}

/** the owner's card as an agent sees it (no email; the public link only when it is on) */
export function agentCard(raw: unknown, origin: string) {
  const c = parseOwnerCard(raw)
  if (!c) return { error: 'Card not found.' as const }
  const a = c.archetype
  return {
    card: {
      name: c.name,
      handle: c.handle,
      archetype: a ? { primary: typeInfo(a.primary), secondary: a.secondary ? typeInfo(a.secondary) : null, scores: a.scores, outOf: QUESTION_COUNT, strongest: strengths(a.scores).strongest, weakest: strengths(a.scores).weakest, updatedAt: a.updatedAt, bestMatch: COMPAT[a.primary].best, complement: COMPAT[a.primary].complement } : null,
      stack: c.stack,
      settings: c.settings,
      referrals: c.referrals,
      channels: c.channels,
      publicUrl: c.settings.isPublic ? `${origin}${cardPath(c.key)}` : null,
      page: '/me/card',
    },
    note: `${CARD_SOURCE_NOTE} Compatibility (bestMatch/complement) is AI쓰발's interpretation. stack is your owner's profile AI list (one list; subscribed = a paid plan; edit with profile_stack_set), only items they show to all members; the card hides it when showAi is off and hides the subscribed marks when showSubs is off. channels = card visits and waitlist sign-ups per share channel (last 90 days).`,
  }
}
