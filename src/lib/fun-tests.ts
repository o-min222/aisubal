import { msg } from '@/i18n/translate'
import { ARCHETYPES, QUESTION_COUNT, type Archetype } from '@/lib/archetypes'

/**
 * A158/A161: the AI 유형 검사 hub (AI Type Check, route /tests): fun tests a member takes and shares. To add a test, add one entry here (and its
 * page); the hub page and the MCP profile_tests_list tool read only this list.
 *  - href: where the test starts (open to guests; whether a guest sees a result is the test's own rule)
 *  - resultHref: the member's own result page, shown on the hub once they have one
 *  - agent: the MCP tools an agent uses to take it for its owner, in order
 */
export type FunTest = {
  id: string
  title: string
  blurb: string
  href: string
  resultHref: string
  questions: number
  minutes: number
  /** types shown as the thumbnail strip (cat drawings) */
  thumbs: readonly Archetype[]
  membersOnlyResult: boolean
  agent: { tools: string[]; note: string }
}

export const FUN_TESTS: readonly FunTest[] = [
  {
    id: 'ai-type',
    title: msg('AI 유형 테스트'),
    blurb: msg('나는 제품 조직에서 어떤 사람일까? 10문항으로 5가지 유형 중 내 유형을 찾고 카드로 공유해요.'),
    href: '/card/test',
    resultHref: '/me/card',
    questions: QUESTION_COUNT,
    minutes: 3,
    thumbs: ARCHETYPES,
    membersOnlyResult: true,
    agent: {
      tools: ['profile_card_diagnose_guide', 'profile_card_submit_diagnosis', 'profile_card_get'],
      note: "Your owner takes the survey themselves (start URL). Your part is different: help assess their builder type from everything you can access about how they work with AI (all past conversations and sessions, memory, projects and repos, tools, routines, other agents, their AI쓰발 profile) — profile_card_diagnose_guide, then profile_card_submit_diagnosis with per-type scores and the evidence you saw (applied at once when they asked for it, else a draft they confirm). Every agent's latest diagnosis is averaged and blended 50/50 with their survey. Do not answer the survey on their behalf. profile_card_get shows the result and share link.",
    },
  },
]

export const TESTS_HUB_PATH = '/tests'
