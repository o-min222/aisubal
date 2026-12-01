import type { LinkVisibility } from '@/lib/profile-rules'
import {
  SKILL_TYPES,
  agentsFromConnected,
  mergeSkillOrder,
  type MemberAgent,
  type StackGroup,
  type StackGroupData,
  type StackItem,
} from '@/lib/profile-stack'
import { listMemberTools } from './tools'
import { listProfileAgents } from './tokens'
import { sb, isMock } from './client'

/**
 * Profile stack (0016, 0026, 0171): 활용하는 AI (one list, per-item 구독 중) / 스킬 extras (per-chip visibility)
 * + agents derived from 내 에이전트 (connected agents shown on the profile).
 * Visibility is enforced in SQL (profile_stack); catalog skills come from
 * the existing '사용 중' tool usage (tool_users), one source of truth.
 */
export type ProfileStack = {
  /** 활용하는 AI — items carry subscribed (A156: the old 구독 list is merged in) */
  ai: StackGroupData
  /** tool_users skills/plugins/MCP + free-text extras */
  skills: StackGroupData
  /** free-text extras only (owner editor) */
  skillExtras: string[]
  agents: MemberAgent[]
}

type StackSaveItem = { label: string; entryId: string | null; visibility?: LinkVisibility | null; subscribed?: boolean; plan?: string | null }
/** A160: plan = the AI's plan (free | paid | a name, see ai-plans.ts); subscribed is derived (a plan other than free) */
export type AiListItem = { label: string; subscribed: boolean; plan?: string | null }

type StackSaveInput = {
  ai: StackSaveItem[]
  skills: StackSaveItem[]
  vis: Record<StackGroup, LinkVisibility>
}

type RawGroup = { visibility: LinkVisibility | null; items: StackItem[] } | null
type RawStack = { ai: RawGroup; skills: RawGroup }

type MockStack = { save: StackSaveInput }
const g = globalThis as unknown as { __aisubalStack?: Map<string, MockStack> }
const mockStore = (): Map<string, MockStack> => (g.__aisubalStack ??= new Map())

const MOCK_DEFAULTS: Record<string, MockStack> = {
  'dev-user-id': {
    save: {
      ai: [
        { label: 'Claude', entryId: null, subscribed: true, plan: 'Max' },
        { label: 'ChatGPT', entryId: null, subscribed: true, plan: 'Plus' },
        { label: 'Gemini', entryId: null, plan: 'free' },
        { label: 'Cursor', entryId: null, subscribed: true, plan: 'Pro', visibility: 'friends' as const },
        { label: 'Grok', entryId: null },
        { label: 'Claude Code', entryId: null },
      ],
      skills: [{ label: 'Raycast AI', entryId: null }],
      vis: { ai: 'members', skills: 'members' },
    },
  },
  'member-1': {
    save: {
      ai: [...['Claude', 'ChatGPT', 'Perplexity'].map((label) => ({ label, entryId: null })), { label: 'Claude Pro', entryId: null, subscribed: true }],
      skills: [],
      vis: { ai: 'members', skills: 'members' },
    },
  },
}

function mockRaw(viewerId: string, memberId: string): RawStack {
  const own = viewerId === memberId
  const s = mockStore().get(memberId) ?? MOCK_DEFAULTS[memberId]
  const can = (v: LinkVisibility) => own || v === 'members' // mock: no friends
  const grp = (k: StackGroup): RawGroup => {
    if (!s) return { visibility: own ? 'members' : null, items: [] }
    const vis = s.save.vis[k]
    return can(vis)
      ? { visibility: own ? vis : null, items: s.save[k].filter((i) => !i.visibility || can(i.visibility)).map((i) => ({ label: i.label, entry: i.entryId ? { id: i.entryId, slug: '', name: i.label, iconUrl: null } : null, visibility: own ? (i.visibility ?? null) : null, subscribed: i.subscribed === true, plan: i.plan ?? null })) }
      : null
  }
  return {
    ai: grp('ai'),
    skills: grp('skills'),
  }
}

export async function getProfileStack(viewerId: string, memberId: string): Promise<ProfileStack> {
  const own = viewerId === memberId
  let raw: RawStack
  if (isMock()) raw = mockRaw(viewerId, memberId)
  else {
    const supabase = await sb()
    const { data, error } = await supabase.rpc('profile_stack', { p_member: memberId })
    if (error || !data) raw = { ai: null, skills: null }
    else raw = data as RawStack
  }
  const [tools, connected] = await Promise.all([
    raw.skills ? listMemberTools(memberId).catch(() => []) : Promise.resolve([]),
    listProfileAgents(viewerId, memberId).catch(() => []),
  ])
  const skillTools: StackItem[] = tools
    .filter((t) => SKILL_TYPES.includes(t.type))
    .map((t) => ({ label: t.name, entry: { id: t.id, slug: t.slug, name: t.name, iconUrl: t.icon_url, type: t.type } }))
  const saved = raw.skills?.items ?? []
  return {
    ai: raw.ai,
    // A90: one owner-chosen order across '사용 중' tools and free-text extras
    skills: raw.skills ? { visibility: raw.skills.visibility, items: mergeSkillOrder(saved, skillTools) } : null,
    skillExtras: saved.filter((i) => !i.entry).map((i) => i.label),
    agents: agentsFromConnected(memberId, connected, own),
  }
}

export async function saveProfileStack(memberId: string, input: StackSaveInput): Promise<void> {
  if (isMock()) {
    const cur = mockStore().get(memberId) ?? MOCK_DEFAULTS[memberId] ?? { save: input }
    mockStore().set(memberId, { ...cur, save: input })
    return
  }
  const supabase = await sb()
  const { error } = await supabase.rpc('profile_stack_save', { p: input })
  if (error) throw new Error(error.message)
}


/** A155/A156 mock: what a public card may show (group and item shown to all members), same rule as SQL card__ai */
export function mockCardStack(memberId: string): AiListItem[] {
  const s = mockStore().get(memberId) ?? MOCK_DEFAULTS[memberId]
  if (!s || s.save.vis.ai !== 'members') return []
  return s.save.ai.filter((i) => !i.visibility || i.visibility === 'members').map((i) => ({ label: i.label, subscribed: i.subscribed === true, plan: i.plan ?? null }))
}

/** A156 mock: stack__set_items (kept names keep their lock and gallery link) */
export function mockSetItems(memberId: string, items: AiListItem[], addOnly = false): void {
  const cur = mockStore().get(memberId) ?? MOCK_DEFAULTS[memberId] ?? { save: { ai: [], skills: [], vis: { ai: 'members', skills: 'members' } } }
  const old = new Map(cur.save.ai.map((i) => [i.label.toLowerCase(), i]))
  const wanted: AiListItem[] = addOnly ? [...cur.save.ai.map((i) => ({ label: i.label, subscribed: i.subscribed === true, plan: i.plan ?? null })), ...items] : items
  const seen = new Map<string, StackSaveItem>()
  for (const it of wanted) {
    const k = it.label.trim().toLowerCase()
    const prev = seen.get(k)
    // same rule as SQL stack__set_items: a plan already set wins; a legacy subscribed with no plan keeps a paid one or becomes 유료
    const plan = it.plan !== undefined ? it.plan ?? null : it.subscribed ? (old.get(k)?.plan && old.get(k)?.plan !== 'free' ? old.get(k)!.plan! : 'paid') : old.get(k)?.plan === 'free' ? 'free' : null
    if (prev) {
      prev.subscribed = prev.subscribed || it.subscribed
      prev.plan ??= plan
    } else if (seen.size < 40) seen.set(k, { label: it.label.trim(), entryId: old.get(k)?.entryId ?? null, visibility: old.get(k)?.visibility ?? null, plan, subscribed: plan !== null && plan !== 'free' })
  }
  mockStore().set(memberId, { save: { ...cur.save, ai: [...seen.values()] } })
}

/** old two-list shape (use / subscribe; null = unchanged) → one list, same rule as SQL stack__set */
export function itemsFromLists(current: AiListItem[], use: string[] | null, subscribe: string[] | null): AiListItem[] {
  const u = use ?? current.filter((i) => !i.subscribed).map((i) => i.label)
  const s = subscribe ?? current.filter((i) => i.subscribed).map((i) => i.label)
  const sub = new Set(s.map((x) => x.trim().toLowerCase()))
  const inU = new Set(u.map((x) => x.trim().toLowerCase()))
  return [...u.map((label) => ({ label, subscribed: sub.has(label.trim().toLowerCase()) })), ...s.filter((x) => !inU.has(x.trim().toLowerCase())).map((label) => ({ label, subscribed: true }))]
}

/** A155 mock: mcp_stack_set (old shape) */
export function mockSetStack(memberId: string, use: string[] | null, subscribe: string[] | null): void {
  const cur = (mockStore().get(memberId) ?? MOCK_DEFAULTS[memberId])?.save.ai ?? []
  mockSetItems(memberId, itemsFromLists(cur.map((i) => ({ label: i.label, subscribed: i.subscribed === true, plan: i.plan ?? null })), use, subscribe))
}

/** my whole AI list (every item, any visibility) — the survey's prefill */
export async function getMyAiList(memberId: string): Promise<AiListItem[]> {
  const st = await getProfileStack(memberId, memberId)
  return (st.ai?.items ?? []).map((i) => ({ label: i.label, subscribed: i.subscribed === true, plan: i.plan ?? null }))
}
