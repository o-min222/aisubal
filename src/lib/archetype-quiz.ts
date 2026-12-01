import { msg } from '@/i18n/translate'
import { ARCHETYPES, QUESTION_COUNT, scoreAnswers, type Archetype, type TestResult } from '@/lib/archetypes'

/**
 * A155: the survey's questions and the answer → type mapping. SERVER-ONLY by convention (tests/a155 fails if a
 * 'use client' module imports it): browsers get the question text with letter options and send letters back, so
 * the type is computed (and shown) only by the server, for members.
 */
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

export const LETTERS = ['a', 'b', 'c', 'd', 'e'] as const
export type Letter = (typeof LETTERS)[number]

/** ['a','c',…] → archetypes (null when the shape is wrong) */
export function answersFromLetters(raw: unknown): Archetype[] | null {
  if (!Array.isArray(raw) || raw.length !== QUESTION_COUNT || QUESTIONS.length !== QUESTION_COUNT) return null
  const out: Archetype[] = []
  for (let i = 0; i < raw.length; i++) {
    const k = LETTERS.indexOf(String(raw[i]).trim().toLowerCase() as Letter)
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

export type ClientQuestion = { id: string; q: string; options: { id: Letter; text: string }[] }
/** what the browser gets: translated text, letter ids only */
export const clientQuestions = (t: (k: string) => string): ClientQuestion[] =>
  QUESTIONS.map((q, i) => ({ id: q.id, q: t(q.q), options: displayOrder(i).map((a, k) => ({ id: LETTERS[k], text: t(q.options[a]) })) }))
