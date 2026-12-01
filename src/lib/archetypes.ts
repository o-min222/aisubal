import { msg } from '@/i18n/translate'

/**
 * A155: 프로필 카드 — the five product-team archetypes Boris Cherny (Claude Code, Anthropic) described on X,
 * 2026-06-28 (UTC). The names and the one-line definitions in BORIS_DEFINITION are his, quoted; everything else
 * here (questions, identity lines, strengths, compatibility) is AI쓰발's own interpretation and is labelled so in
 * the UI. Pure module: shared by the test page, the API, the card, the OG image and MCP.
 */
export const ARCHETYPE_SOURCE = {
  author: 'Boris Cherny',
  url: 'https://x.com/bcherny/status/2071379474277613732',
  date: '2026-06-28',
  coverage: 'https://www.businessinsider.com/job-archetypes-ai-claude-codes-boris-cherny-2026-6',
} as const

export const ARCHETYPES = ['prototyper', 'builder', 'sweeper', 'grower', 'maintainer'] as const
export type Archetype = (typeof ARCHETYPES)[number]
export const isArchetype = (v: unknown): v is Archetype => typeof v === 'string' && (ARCHETYPES as readonly string[]).includes(v)

/** Boris Cherny's own words (English, verbatim from the post) */
export const BORIS_DEFINITION: Record<Archetype, string> = {
  prototyper: "comes up with brand new ideas; churns out many ideas, most of which don't ship",
  builder: 'quickly turns a prototype/idea into production-grade product/infra',
  sweeper: 'cleans up the UI, simplifies the code and system, unships, optimizes performance',
  grower: 'takes a product that has been built and iterates on it to improve Product-Market Fit',
  maintainer: 'owns a mature system to make it secure, reliable, fast, and efficient as it scales',
}

/** Product stages from the same post: "pre-PMF needs 1+2+3; growing needs 2+3+4 and some 5; strong PMF needs 3+4+5 and some 2" */
export type Stage = 'pre_pmf' | 'growing' | 'strong_pmf'
export const STAGE_LABEL: Record<Stage, string> = { pre_pmf: msg('PMF 이전의 새 제품'), growing: msg('PMF를 찾고 크는 제품'), strong_pmf: msg('PMF가 단단한 제품') }
/** some: his "and some 2" / "and some 5" — the type helps there, in smaller numbers */
export const BORIS_STAGES: Record<Archetype, { stage: Stage; some?: true }[]> = {
  prototyper: [{ stage: 'pre_pmf' }],
  builder: [{ stage: 'pre_pmf' }, { stage: 'growing' }, { stage: 'strong_pmf', some: true }],
  sweeper: [{ stage: 'pre_pmf' }, { stage: 'growing' }, { stage: 'strong_pmf' }],
  grower: [{ stage: 'growing' }, { stage: 'strong_pmf' }],
  maintainer: [{ stage: 'growing', some: true }, { stage: 'strong_pmf' }],
}

type TypeCopy = { name: string; en: string; identity: string; translation: string; description: string; strengths: [string, string, string]; color: string }
/** name: Korean label; en: Boris's name. identity/description/strengths are ours. translation: our Korean rendering of his line. */
export const ARCHETYPE_COPY: Record<Archetype, TypeCopy> = {
  prototyper: {
    name: msg('프로토타이퍼'), en: 'Prototyper', color: '#7c5cff',
    identity: msg('회의가 끝나기 전에 일단 만들어 보는 사람'),
    translation: msg('새 아이디어를 내고, 많이 만들어 보며, 그중 대부분은 출시되지 않아요.'),
    description: msg('빈 화면 앞에서 가장 빨라요. 말로 설명하기보다 돌아가는 걸 먼저 보여 주고, 버려지는 시도도 탐색의 일부로 여겨요.'),
    strengths: [msg('빠른 실험'), msg('0→1 아이디어'), msg('버려도 아깝지 않은 시도')],
  },
  builder: {
    name: msg('빌더'), en: 'Builder', color: '#2f7cf6',
    identity: msg('맡기면 진짜 제품이 되어 나오는 사람'),
    translation: msg('프로토타입이나 아이디어를 빠르게 프로덕션 수준의 제품·인프라로 만들어요.'),
    description: msg('데모를 실제 사용자가 쓰는 제품으로 바꾸는 데 강해요. 끝까지 붙여서 배포하는 힘이 있어요.'),
    strengths: [msg('끝까지 구현'), msg('프로덕션 품질'), msg('빠른 출시')],
  },
  sweeper: {
    name: msg('스위퍼'), en: 'Sweeper', color: '#14a37f',
    identity: msg('덜어내서 더 좋게 만드는 사람'),
    translation: msg('UI를 정리하고, 코드와 시스템을 단순하게 만들고, 기능을 빼고, 성능을 최적화해요.'),
    description: msg('복잡한 것을 보면 무엇을 지울지부터 보여요. 군더더기를 걷어내 제품을 가볍고 빠르게 만들어요.'),
    strengths: [msg('단순화'), msg('정리와 언쉽'), msg('성능 최적화')],
  },
  grower: {
    name: msg('그로워'), en: 'Grower', color: '#f08c00',
    identity: msg('만든 걸 사람들이 원하는 모양으로 키우는 사람'),
    translation: msg('이미 만들어진 제품을 반복 개선해 제품-시장 적합성(PMF)을 높여요.'),
    description: msg('출시는 시작일 뿐이라고 생각해요. 사용자 반응과 숫자를 보며 계속 고쳐서 제품을 맞춰 가요.'),
    strengths: [msg('사용자 이해'), msg('지표 기반 개선'), msg('꾸준한 반복')],
  },
  maintainer: {
    name: msg('메인테이너'), en: 'Maintainer', color: '#5c6370',
    identity: msg('커져도 무너지지 않게 지키는 사람'),
    translation: msg('성숙한 시스템을 맡아, 규모가 커져도 안전하고 믿을 수 있고 빠르고 효율적이게 해요.'),
    description: msg('조용히 잘 돌아가는 시스템이 최고의 성과라고 여겨요. 위험을 먼저 보고, 규모가 커져도 버티게 만들어요.'),
    strengths: [msg('안정성'), msg('보안과 신뢰성'), msg('규모와 효율')],
  },
}

/**
 * AI쓰발's interpretation (not Boris Cherny's): best = the natural hand-off partner in his
 * prototype → build → sweep → grow → maintain flow; complement = the one who covers your blind spot.
 */
export const COMPAT: Record<Archetype, { best: Archetype; complement: Archetype; bestWhy: string; complementWhy: string }> = {
  prototyper: { best: 'builder', complement: 'maintainer', bestWhy: msg('내가 던진 아이디어를 진짜 제품으로 받아 줘요.'), complementWhy: msg('빠른 실험 뒤에 남는 위험을 먼저 봐 줘요.') },
  builder: { best: 'prototyper', complement: 'grower', bestWhy: msg('다음에 만들 가치 있는 걸 계속 가져와요.'), complementWhy: msg('출시한 뒤 사람들이 정말 쓰는지 확인해 줘요.') },
  sweeper: { best: 'builder', complement: 'prototyper', bestWhy: msg('빠르게 만든 것을 함께 단단하고 가볍게 다듬어요.'), complementWhy: msg('덜어내는 나와 반대로, 새로 채울 것을 가져와요.') },
  grower: { best: 'sweeper', complement: 'builder', bestWhy: msg('개선할 곳을 찾으면 군더더기를 걷어내 줘요.'), complementWhy: msg('필요한 기능을 빠르게 만들어 줘요.') },
  maintainer: { best: 'grower', complement: 'prototyper', bestWhy: msg('커지는 제품의 방향을 잡고, 나는 그 규모를 지켜요.'), complementWhy: msg('안정만 보던 시야에 새로운 가능성을 열어 줘요.') },
}

export type Pairing = 'same' | 'best' | 'complement' | 'neighbor'
/** my type vs yours (our interpretation) */
export function pairing(a: Archetype, b: Archetype): Pairing {
  if (a === b) return 'same'
  if (COMPAT[a].best === b || COMPAT[b].best === a) return 'best'
  if (COMPAT[a].complement === b || COMPAT[b].complement === a) return 'complement'
  return 'neighbor'
}
export const PAIRING_LABEL: Record<Pairing, string> = {
  same: msg('같은 유형: 서로의 속도를 잘 알아요'),
  best: msg('찰떡 파트너: 일이 자연스럽게 이어져요'),
  complement: msg('보완 관계: 서로의 빈틈을 채워요'),
  neighbor: msg('무난한 조합: 함께하면 시야가 넓어져요'),
}

type Question = { id: string; q: string; options: Record<Archetype, string> }
/** 10 situations, one option per archetype. Display order is rotated per question (displayOrder) so the position never gives the type away. */
export const QUESTIONS: Question[] = [
  { id: 'idea', q: msg('새 기능 아이디어가 떠올랐어요. 가장 먼저 하는 일은?'), options: {
    prototyper: msg('30분 안에 대충 돌아가는 걸 만들어 본다'), builder: msg('실제 사용자가 쓸 수 있게 어떻게 만들지 설계한다'), sweeper: msg('뭘 빼면 이미 있는 걸로 해결되는지 본다'), grower: msg('사람들이 정말 원하는지 반응부터 확인한다'), maintainer: msg('지금 시스템에 어떤 부담이 될지 따져 본다') } },
  { id: 'demo', q: msg('팀의 프로토타입 반응이 좋아요. 당신이 맡을 일은?'), options: {
    prototyper: msg('다음에 실험할 아이디어를 세 개 더 낸다'), builder: msg('이번 주 안에 프로덕션으로 올린다'), sweeper: msg('붙어 있는 군더더기를 걷어내 핵심만 남긴다'), grower: msg('누가 왜 좋아하는지 보고 지표를 세운다'), maintainer: msg('사람이 몰려도 버틸지, 보안 구멍은 없는지 본다') } },
  { id: 'proud', q: msg('가장 뿌듯한 순간은?'), options: {
    prototyper: msg('아무도 안 해본 걸 처음 돌아가게 했을 때'), builder: msg('데모가 진짜 서비스가 되어 배포됐을 때'), sweeper: msg('코드를 잔뜩 지웠는데 더 잘 돌아갈 때'), grower: msg('숫자가 꾸준히 오를 때'), maintainer: msg('몇 달째 장애 없이 조용할 때') } },
  { id: 'night', q: msg('마감 전날 밤, 당신은 아마…'), options: {
    prototyper: msg('마감과 상관없는 새 아이디어를 몰래 만들고 있다'), builder: msg('빠진 기능을 마저 붙이고 배포 준비를 한다'), sweeper: msg('화면과 문구를 다듬고 느린 곳을 고친다'), grower: msg('출시 후에 볼 지표와 실험을 준비한다'), maintainer: msg('롤백 계획과 모니터링 알림을 점검한다') } },
  { id: 'ai', q: msg('AI를 가장 많이 쓰는 방식은?'), options: {
    prototyper: msg('떠오른 아이디어를 바로 프로토타입으로 뽑는다'), builder: msg('큰 기능을 끝까지 구현시킨다'), sweeper: msg('리팩터링, 중복 제거, 정리를 맡긴다'), grower: msg('사용자 피드백과 데이터를 분석시킨다'), maintainer: msg('테스트, 보안 점검, 장애 원인 분석을 맡긴다') } },
  { id: 'say', q: msg('팀에서 자주 하는 말은?'), options: {
    prototyper: msg('"일단 만들어 보죠"'), builder: msg('"이거 제가 끝까지 붙여 볼게요"'), sweeper: msg('"이거 빼도 되지 않아요?"'), grower: msg('"사람들이 이걸 왜 안 쓰는지 봐야 해요"'), maintainer: msg('"이게 커지면 어디가 먼저 터질까요?"') } },
  { id: 'quarter', q: msg('다음 분기에 딱 하나만 고른다면?'), options: {
    prototyper: msg('완전히 새로운 제품 실험'), builder: msg('로드맵의 핵심 기능 출시'), sweeper: msg('오래된 기능 정리와 성능 개선'), grower: msg('재방문과 전환율 개선'), maintainer: msg('안정성과 비용 효율 개선') } },
  { id: 'read', q: msg('남의 코드나 문서를 처음 볼 때 먼저 보이는 것은?'), options: {
    prototyper: msg('이걸로 뭘 새로 만들 수 있을까'), builder: msg('이걸 어떻게 완성할까'), sweeper: msg('복잡하거나 필요 없는 부분'), grower: msg('사용자에게 어떤 가치를 주는지'), maintainer: msg('깨지기 쉬운 곳과 위험') } },
  { id: 'worst', q: msg('가장 견디기 힘든 상황은?'), options: {
    prototyper: msg('아이디어를 내도 아무도 만들어 보지 않을 때'), builder: msg('데모만 쌓이고 출시가 안 될 때'), sweeper: msg('아무도 안 쓰는 기능이 계속 쌓일 때'), grower: msg('만들고 나서 아무도 결과를 안 볼 때'), maintainer: msg('같은 장애가 반복될 때') } },
  { id: 'intro', q: msg('동료가 당신을 이렇게 소개해요'), options: {
    prototyper: msg('"아이디어 공장"'), builder: msg('"맡기면 출시되는 사람"'), sweeper: msg('"정리의 신"'), grower: msg('"숫자로 말하는 사람"'), maintainer: msg('"믿고 맡기는 수비수"') } },
]

/** option order for question i: rotate the five types so no position always means the same type */
export const displayOrder = (i: number): Archetype[] => ARCHETYPES.map((_, k) => ARCHETYPES[(k + i * 2) % ARCHETYPES.length])

export type Scores = Record<Archetype, number>
export type TestResult = { primary: Archetype; secondary: Archetype | null; scores: Scores }

/**
 * One point per answer. Ties go to the type picked most recently (the later answers break it).
 * secondary: Boris notes many people span two roles — shown when the runner-up has at least 3 points.
 */
export function scoreAnswers(answers: readonly unknown[]): TestResult | null {
  if (!Array.isArray(answers) || answers.length !== QUESTIONS.length || !answers.every(isArchetype)) return null
  const scores = Object.fromEntries(ARCHETYPES.map((a) => [a, 0])) as Scores
  const last = Object.fromEntries(ARCHETYPES.map((a) => [a, -1])) as Record<Archetype, number>
  answers.forEach((a, i) => {
    scores[a] += 1
    last[a] = i
  })
  const ranked = [...ARCHETYPES].sort((x, y) => scores[y] - scores[x] || last[y] - last[x])
  const secondary = scores[ranked[1]] >= 3 ? ranked[1] : null
  return { primary: ranked[0], secondary, scores }
}

/** a stored result is trusted only when its scores add up and match the primary */
export function validResult(r: { primary?: unknown; secondary?: unknown; scores?: unknown } | null | undefined): r is TestResult {
  if (!r || !isArchetype(r.primary) || (r.secondary != null && !isArchetype(r.secondary))) return false
  const s = r.scores as Record<string, unknown> | null
  if (!s || typeof s !== 'object') return false
  const vals = ARCHETYPES.map((a) => s[a])
  if (!vals.every((v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= QUESTIONS.length)) return false
  return (vals as number[]).reduce((x, y) => x + y, 0) === QUESTIONS.length && (s[r.primary] as number) === Math.max(...(vals as number[]))
}

/** the visitor's own result, kept in this browser until they join (never sent anywhere but our API) */
export const LOCAL_RESULT_KEY = 'aisubal_archetype_result'

/** /card/[key]: a handle (lower-case) or a member id */
export const CARD_KEY_RE = /^(?:[a-z0-9_]{3,20}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/
export const cardPath = (key: string) => `/card/${encodeURIComponent(key)}`
