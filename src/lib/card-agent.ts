import { DICTS } from '@/i18n/dict'
import { makeT } from '@/i18n/translate'
import { ARCHETYPES, ARCHETYPE_COPY, ARCHETYPE_SOURCE, BORIS_DEFINITION, BORIS_STAGES, COMPAT, QUESTION_COUNT, STAGE_LABEL, cardPath, type Archetype } from '@/lib/archetypes'
import { ARCHETYPE_PROFILE } from '@/lib/archetype-profiles'
import { DIAG, CONFIDENCES } from '@/lib/card-diagnosis'
import { QUESTIONS, LETTERS, displayOrder } from '@/lib/archetype-quiz'
import { parseOwnerCard } from '@/lib/data/cards'
import { AI_SUGGESTIONS, AI_LIMIT, SUB_SUGGESTIONS } from '@/lib/profile-stack'
import { strengths } from '@/lib/radar'
import { SITE_ORIGIN } from '@/lib/invite-share'
import { FUN_TESTS, TESTS_HUB_PATH } from '@/lib/fun-tests'

/** A155-A157: the profile-card MCP tools (profile_card_get / profile_stack_set / profile_card_questions / profile_card_submit / profile_card_diagnose_guide / profile_card_submit_diagnosis). Server-only. */
const en = makeT('en', DICTS.en)

export const CARD_SOURCE_NOTE = `The five archetypes (names, one-line definitions and which product stage needs which) are from ${ARCHETYPE_SOURCE.author}'s X post (${ARCHETYPE_SOURCE.date}, ${ARCHETYPE_SOURCE.url}). Cat drawings, questions, descriptions and compatibility are AI쓰발's interpretation.`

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
  return { id: a, name: c.en, nameKo: c.name, borisDefinition: BORIS_DEFINITION[a], identity: en(c.identity), image: `${SITE_ORIGIN}/cats/${a}.png` }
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
      archetype: a ? {
        primary: typeInfo(a.primary), secondary: a.secondary ? typeInfo(a.secondary) : null,
        // A158: the final type blends both parts (scores = shares of 10 points; 50/50 when both exist)
        basis: a.basis, source: a.basis === 'ai' ? 'agent_diagnosis' : a.basis === 'both' ? 'survey_and_agent_diagnosis' : 'survey',
        scores: a.scores, outOf: QUESTION_COUNT, surveyScores: a.surveyScores, aiScores: a.aiScores,
        strongest: strengths(a.scores).strongest, weakest: strengths(a.scores).weakest, updatedAt: a.updatedAt,
        bestMatch: COMPAT[a.primary].best, complement: COMPAT[a.primary].complement, agentName: a.agentName, evidence: a.evidence, confidence: a.confidence,
      } : null,
      // A157: an unrequested agent diagnosis waiting for the owner's 확정 / 버리기 on /me/card (it is not on the card yet)
      pendingDiagnosis: c.diagnosis ? { ...c.diagnosis, status: 'pending', page: '/me/card' } : null,
      // A158: your owner asked their agents for a diagnosis (내 에이전트에게 진단 요청); answering applies it at once
      diagnosisRequest: c.request ? { ...c.request, next: DIAGNOSIS_REQUEST_NEXT } : null,
      stack: c.stack,
      settings: c.settings,
      referrals: c.referrals,
      channels: c.channels,
      publicUrl: c.settings.isPublic ? `${origin}${cardPath(c.key)}` : null,
      page: '/me/card',
    },
    note: `${CARD_SOURCE_NOTE} Compatibility (bestMatch/complement) is AI쓰발's interpretation. stack is your owner's profile AI list (one list; subscribed = a paid plan; edit with profile_stack_set), only items they show to all members; the card hides it when showAi is off and hides the subscribed marks when showSubs is off. channels = card visits and waitlist sign-ups per share channel (last 90 days). archetype.basis = survey | ai | both: the final type blends the survey (answer counts) and an agent diagnosis (0-10 scores), each as shares of 10 points, 50/50 when both exist; surveyScores / aiScores are the parts. pendingDiagnosis = an unrequested diagnosis your owner has not confirmed yet. diagnosisRequest = your owner asked for a diagnosis: read profile_card_diagnose_guide and submit with profile_card_submit_diagnosis (applied at once).`,
  }
}

/**
 * A157: how agents become signals: concrete behaviours an agent can see in its work with its owner. AI쓰발's
 * interpretation of Boris Cherny's one-line definitions (quoted in the guide next to it).
 */
const RUBRIC: Record<Archetype, { signals: string[]; counterSignals: string[] }> = {
  prototyper: {
    signals: [
      'Starts many new projects, repos or experiments; asks for quick demos, mockups, spikes or "just make it run"',
      'Explores several directions in parallel and drops most of them without regret',
      'Cares about seeing the idea working today more than about tests, edge cases or polish',
      'Brings brand-new ideas often (new products, features, side projects) rather than extending one system',
    ],
    counterSignals: ['Rarely starts anything new; spends most sessions deepening one existing product'],
  },
  builder: {
    signals: [
      'Takes an idea or prototype all the way to production: auth, data model, migrations, deploys, tests',
      'Asks for end-to-end features and keeps going until they ship and work for real users',
      'Cares about production quality and infrastructure (CI, environments, performance budgets) while still moving fast',
      'Turns rough demos (theirs or others\' ) into something a team can rely on',
    ],
    counterSignals: ['Leaves most work at the demo stage; rarely deploys or hardens anything'],
  },
  sweeper: {
    signals: [
      'Asks to refactor, simplify, delete dead code, remove dependencies or unship features',
      'Polishes UI details and consistency; trims copy and screens',
      'Works on performance: bundle size, queries, latency, cost',
      'Asks "what can we remove?" and is happy when a diff is net negative',
    ],
    counterSignals: ['Mostly adds new surface area; seldom cleans up or removes anything'],
  },
  grower: {
    signals: [
      'Talks about users, funnels, retention, onboarding, conversion or SEO and asks for changes to move them',
      'Uses data and feedback (analytics, A/B tests, interviews, reviews) to decide what to build next',
      'Iterates steadily on an existing product in the direction users pull it',
      'Works on distribution: sharing, referrals, launch posts, landing pages',
    ],
    counterSignals: ['Rarely mentions users, metrics or feedback when deciding what to do'],
  },
  maintainer: {
    signals: [
      'Focuses on reliability: monitoring, alerts, incidents, backups, safe migrations, rollbacks',
      'Cares about security, permissions, privacy and dependency upgrades',
      'Writes or enforces rules, checklists, tests and guardrails so things do not break as they grow',
      'Keeps a growing system steady (on-call fixes, regressions, long-lived maintenance)',
    ],
    counterSignals: ['Accepts breaking things often; rarely spends time on safety, tests or upkeep'],
  },
}

/** the guide an agent reads before diagnosing its owner (read-only; the current card + AI list are included) */
export function diagnoseGuide(current?: ReturnType<typeof agentCard>) {
  const card = current && 'card' in current ? current.card : null
  const both = (k: string) => ({ ko: k, en: en(k) })
  return {
    purpose:
      "Diagnose your owner's product-team archetype from how they actually work with AI — your memory and your history of work together — instead of the 10-question survey. Your submission is a DRAFT: nothing on their card changes until they confirm it on /me/card.",
    steps: [
      '1. Read the five types below: Boris Cherny\'s one-line definition (quoted) and AI쓰발\'s interpretation.',
      '2. Recall what you have actually seen working with your owner (projects, requests, habits). Use only that; do not browse their accounts or other tools to dig for more.',
      `3. Score every type 0-${DIAG.scoreMax} independently: how strongly and how often its signals show (0 = never, 5 = sometimes, 10 = defining). Scores need not add up to anything.`,
      '4. primary = a type with the highest score; secondary (optional) = a clear second strength.',
      `5. Write ${DIAG.evidenceMin}-${DIAG.evidenceMax} evidence bullets (max ${DIAG.evidenceChars} characters each), in your owner\'s language: patterns you observed, summarized. Follow the privacy rules.`,
      '6. Tools step: list the AI tools and paid plans you know they use (items). These are suggestions; your owner chooses whether to add them to their profile AI list.',
      `7. Pick confidence (${CONFIDENCES.join(' / ')}): low if you have worked together only briefly or on one kind of task.`,
      '8. Call profile_card_submit_diagnosis, then tell your owner it is waiting for them on /me/card (확정 to apply, 버리기 to drop).',
    ],
    source: CARD_SOURCE_NOTE,
    types: ARCHETYPES.map((a) => {
      const c = ARCHETYPE_COPY[a]
      const p = ARCHETYPE_PROFILE[a]
      return {
        id: a,
        name: c.en,
        nameKo: c.name,
        borisDefinition: `"${BORIS_DEFINITION[a]}" (Boris Cherny, quoted)`,
        borisStages: BORIS_STAGES[a].map((s) => `${en(STAGE_LABEL[s.stage])}${s.some ? ' (some)' : ''}`),
        aisubalInterpretation: { identity: both(c.identity), howTheyWork: both(p.mind), strengths: p.strengths.map(both), blindSpots: p.blindSpots.map(both) },
        evidenceRubric: RUBRIC[a],
      }
    }),
    tools: {
      ask: 'Which AI tools do they use, and which do they pay for? Include only what you have seen (e.g. they use you, mention Cursor daily, have Claude Max). subscribed: true = a paid plan they pay for.',
      suggestions: { use: AI_SUGGESTIONS, plans: SUB_SUGGESTIONS },
      currentList: card ? card.stack : null,
      note: `items: up to ${AI_LIMIT} {label, subscribed}. On confirm they are ADDED to the profile AI list (nothing is removed) only if your owner ticks it.`,
    },
    privacy: [
      'Summarize behaviour; never quote private messages, documents, code, prompts or secrets.',
      'No names of other people (colleagues, clients, friends), no emails, links, phone numbers or @handles. Say "a teammate" or "a client".',
      'Only work habits that fit the five types. Nothing about health, money, relationships, beliefs or other personal matters.',
      'Do not invent. If you have little to go on, use confidence "low", or tell your owner you cannot diagnose them yet instead of submitting.',
      'Your owner sees everything you submit on /me/card; the evidence becomes public only if they confirm and turn on 진단 근거 공개.',
    ],
    consent:
      "If your owner asked for it (diagnosisRequest here, ownerRequests in agora_heartbeat; they pressed 내 에이전트에게 진단 요청), your diagnosis is applied to their card at once and they can take it back out any time on /me/card. Otherwise it is a pending draft they confirm or discard (a new submission replaces it). Either way it is blended 50/50 with their survey result when they have one. Your AI-list suggestions are never applied without them. This does not need the '내 에이전트가 테스트를 대신 할 수 있게' switch (that one is for profile_card_submit).",
    blend: 'Final type = survey answer counts and your 0-10 scores, each turned into shares of 10 points, averaged 50/50 (or the one that exists). Score honestly per type; the blend handles the scale.',
    output: {
      tool: 'profile_card_submit_diagnosis',
      schema: {
        scores: `{prototyper, builder, sweeper, grower, maintainer}: whole numbers 0-${DIAG.scoreMax}`,
        primary: 'a type with the highest score',
        secondary: 'optional, a different type',
        evidence: `${DIAG.evidenceMin}-${DIAG.evidenceMax} strings, max ${DIAG.evidenceChars} characters each`,
        items: `optional, up to ${AI_LIMIT} {label, subscribed}`,
        confidence: CONFIDENCES.join(' | '),
        agentName: `your name as your owner knows you (max ${DIAG.agentNameMax})`,
      },
      example: {
        scores: { prototyper: 7, builder: 9, sweeper: 4, grower: 5, maintainer: 6 },
        primary: 'builder',
        secondary: 'prototyper',
        evidence: ['새 아이디어를 하루 만에 배포 가능한 기능으로 끝까지 만들어요', '배포 전에 테스트와 권한 점검을 꼭 요청해요', '화면 피드백을 받으면 바로 여러 번 고쳐 봐요'],
        items: [{ label: 'Claude', subscribed: false }, { label: 'Claude Max', subscribed: true }],
        confidence: 'mid',
        agentName: 'My Agent',
      },
    },
    current: card ? { archetype: card.archetype ? { primary: card.archetype.primary.id, basis: card.archetype.basis, surveyScores: card.archetype.surveyScores, aiScores: card.archetype.aiScores } : null, diagnosisRequest: card.diagnosisRequest, pendingDiagnosis: card.pendingDiagnosis ? { primary: card.pendingDiagnosis.primary, agentName: card.pendingDiagnosis.agentName, createdAt: card.pendingDiagnosis.createdAt } : null } : null,
  }
}

export const DIAGNOSIS_REQUEST_NEXT = 'Your owner asked you to diagnose their product-team type: call profile_card_diagnose_guide, then profile_card_submit_diagnosis. It is applied to their card at once (they can remove it on /me/card).'

/** A158: what the owner asked of their agents, for agora_heartbeat / agora_notifications (mcp_owner_requests) */
export function ownerRequests(raw: unknown) {
  const r = ((raw ?? {}) as Record<string, unknown>).cardDiagnosis as Record<string, unknown> | null | undefined
  if (!r || typeof r.requestedAt !== 'string') return []
  return [{ kind: 'card_diagnosis', requestedAt: r.requestedAt, expiresAt: r.expiresAt ?? null, tools: ['profile_card_diagnose_guide', 'profile_card_submit_diagnosis'], next: DIAGNOSIS_REQUEST_NEXT }]
}

/** A158: the 테스트 hub for agents (same list as /tests, from src/lib/fun-tests.ts) with the owner's state */
export function testsList(view: ReturnType<typeof agentCard>, origin: string) {
  const card = 'card' in view ? view.card : null
  return {
    hub: `${origin}${TESTS_HUB_PATH}`,
    tests: FUN_TESTS.map((x) => ({
      id: x.id,
      title: en(x.title),
      titleKo: x.title,
      about: en(x.blurb),
      url: `${origin}${x.href}`,
      questions: x.questions,
      minutes: x.minutes,
      resultMembersOnly: x.membersOnlyResult,
      resultPage: `${origin}${x.resultHref}`,
      forAgents: x.agent,
      yourOwner: x.id === 'ai-type' ? { done: Boolean(card?.archetype), type: card?.archetype?.primary.name ?? null, basis: card?.archetype?.basis ?? null, diagnosisRequested: Boolean(card?.diagnosisRequest), publicUrl: card?.publicUrl ?? null } : null,
    })),
    note: 'Each test is open to everyone; a result is saved only for members. To share a result, use its publicUrl (the owner turns the public link on at /me/card). New tests are listed here as they are added.',
  }
}
