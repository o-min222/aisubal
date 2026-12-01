import { msg } from '@/i18n/translate'
import { ARCHETYPE_COPY, pairing, type Archetype, type Pairing } from '@/lib/archetypes'

/**
 * A162 (t437u): how I get on with a connection who has a type (AI쓰발's interpretation, like COMPAT).
 * 찰떡 = the hand-off partner, 보완 = covers a blind spot, 비슷 = the same type, 자극 = a different angle.
 */
export type Relation = 'friend' | 'mutual' | 'follow' | 'invite'
export type ChemistryPerson = { key: string; name: string; avatarUrl: string | null; primary: Archetype; secondary: Archetype | null; relation: Relation }
export type ChemistryLabel = 'chaltteok' | 'bowan' | 'bisut' | 'jageuk'

const LABEL_OF: Record<Pairing, ChemistryLabel> = { best: 'chaltteok', complement: 'bowan', same: 'bisut', neighbor: 'jageuk' }
export const CHEMISTRY_LABEL: Record<ChemistryLabel, string> = { chaltteok: msg('찰떡'), bowan: msg('보완'), bisut: msg('비슷'), jageuk: msg('자극') }
export const RELATION_LABEL: Record<Relation, string> = { friend: msg('친구'), mutual: msg('맞팔로우'), follow: msg('팔로우'), invite: msg('초대') }
const LABEL_RANK: Record<ChemistryLabel, number> = { chaltteok: 0, bowan: 1, bisut: 2, jageuk: 3 }
const RELATION_RANK: Record<Relation, number> = { friend: 0, mutual: 1, follow: 2, invite: 3 }

/** one line per unordered pair (and per same type): why we click, from "my" side */
const PAIR_REASON: Record<string, string> = {
  'builder|prototyper': msg('던진 아이디어가 바로 진짜 제품으로 이어져요.'),
  'maintainer|prototyper': msg('빠른 실험과 안정이 서로의 브레이크와 엑셀이 돼요.'),
  'builder|sweeper': msg('빠르게 만든 걸 함께 단단하고 가볍게 다듬어요.'),
  'prototyper|sweeper': msg('채우는 쪽과 덜어내는 쪽이라 결과물이 균형 잡혀요.'),
  'grower|sweeper': msg('개선할 곳을 찾으면 군더더기를 걷어내 줘요.'),
  'builder|grower': msg('만든 걸 사람들이 정말 쓰는지 함께 확인해요.'),
  'grower|maintainer': msg('커지는 제품의 방향과 규모를 나눠서 지켜요.'),
  'grower|prototyper': msg('새 아이디어를 숫자로 검증하며 서로 자극해요.'),
  'builder|maintainer': msg('출시하는 힘과 오래 버티게 하는 힘이 만나요.'),
  'maintainer|sweeper': msg('둘 다 위험을 줄이는 쪽이라 손발이 잘 맞아요.'),
  'same|prototyper': msg('둘 다 일단 만들어 보는 타입이라 속도가 잘 맞아요.'),
  'same|builder': msg('둘 다 끝까지 붙여 배포하는 타입이라 믿고 맡겨요.'),
  'same|sweeper': msg('덜어내는 감각이 비슷해서 리뷰가 빨라요.'),
  'same|grower': msg('같은 숫자를 보며 비슷한 질문을 던져요.'),
  'same|maintainer': msg('같은 곳에서 위험을 봐서 대화가 짧아요.'),
}
export function pairReason(me: Archetype, them: Archetype): string {
  if (me === them) return PAIR_REASON[`same|${me}`]
  return PAIR_REASON[[me, them].sort().join('|')]
}

export type ChemistryRow = ChemistryPerson & { label: ChemistryLabel; reason: string }
/** label + reason for each person; 잘 맞는 사람 (찰떡, 보완) first, then the closer relation, then the name */
export function chemistryRows(me: Archetype, people: readonly ChemistryPerson[]): ChemistryRow[] {
  return people
    .map((p) => ({ ...p, label: LABEL_OF[pairing(me, p.primary)], reason: pairReason(me, p.primary) }))
    .sort((a, b) => LABEL_RANK[a.label] - LABEL_RANK[b.label] || RELATION_RANK[a.relation] - RELATION_RANK[b.relation] || a.name.localeCompare(b.name, 'ko'))
}

/** the plain-text line agents and the OG copy use: "김민지 · 빌더 · 찰떡: 던진 아이디어가…" */
export function chemistryLine(r: ChemistryRow, t: (s: string) => string): string {
  return `${r.name} · ${t(ARCHETYPE_COPY[r.primary].name)} · ${t(CHEMISTRY_LABEL[r.label])}: ${t(r.reason)}`
}

export const isRelation = (v: unknown): v is Relation => v === 'friend' || v === 'mutual' || v === 'follow' || v === 'invite'
