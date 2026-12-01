/**
 * Profile "stack" shown on the unified profile card: 활용하는 AI (one list; each item can be marked
 * 요금제 — A156 merged the old 구독 중인 서비스 list into it, A160 made it a per-AI plan), 스킬·플러그인·MCP, and 내 에이전트.
 * Pure (no IO) so it is unit-tested.
 */
import type { LinkVisibility } from '@/lib/profile-rules'
import type { ToolboxType } from '@/lib/supabase/types'
import { msg } from '@/i18n/translate'
import { AI_PLANS, cleanPlan, FREE, PAID, splitPlanLabel } from '@/lib/ai-plans'

export type StackGroup = 'ai' | 'skills'
export type StackEntryRef = { id: string; slug: string; name: string; iconUrl: string | null; type?: ToolboxType | string }
export type StackItem = { label: string; entry: StackEntryRef | null; /** owner only: per-chip lock (null = follow the group) */ visibility?: LinkVisibility | null; /** ai: on a paid plan (derived from plan) */ subscribed?: boolean; /** ai (A160): the plan: free | paid | a plan name (ai-plans.ts) */ plan?: string | null }
/** null = hidden from this viewer */
export type StackGroupData = { visibility: LinkVisibility | null; items: StackItem[] } | null

const AGENT_PLATFORMS = [
  { id: 'grok_bot', label: 'Grok Bot', short: 'G', color: '#111111' },
  { id: 'claude_code', label: 'Claude Code', short: 'C', color: '#d97757' },
  { id: 'custom_gpt', label: 'Custom GPT', short: 'GPT', color: '#10a37f' },
  { id: 'n8n', label: 'n8n', short: 'n8n', color: '#ea4b71' },
  { id: 'own_build', label: msg('직접 만든 에이전트'), short: '⚙', color: '#555555' },
  { id: 'cursor', label: 'Cursor', short: 'Cu', color: '#222222' },
  { id: 'codex', label: 'Codex', short: 'Cx', color: '#0f766e' },
  { id: 'chatgpt', label: 'ChatGPT', short: 'GPT', color: '#10a37f' },
  { id: 'claude', label: 'Claude', short: 'C', color: '#d97757' },
  { id: 'gemini', label: 'Gemini', short: 'Ge', color: '#4f7cff' },
  { id: 'other', label: msg('기타'), short: '•', color: '#888888' },
] as const
export type AgentPlatform = (typeof AGENT_PLATFORMS)[number]['id']
export const platformOf = (id: string | null | undefined) => AGENT_PLATFORMS.find((p) => p.id === id) ?? AGENT_PLATFORMS[AGENT_PLATFORMS.length - 1]

/** Connected (token) activity merged in for display; hour-rounded for others. */
export type AgentConnection = { tokenId: string; lastActiveAt: string | null; activityCount: number; href: string; avatarUrl?: string | null; brand?: string | null }
export type MemberAgent = { id: string; name: string; platform: AgentPlatform; model: string; role: string; url: string; visibility: LinkVisibility | null; connected: AgentConnection | null }

export const STACK_LIMIT = 20
/** the merged AI list (use + subscriptions) holds up to 40 */
export const AI_LIMIT = 40
export const stackLimit = (g: StackGroup) => (g === 'ai' ? AI_LIMIT : STACK_LIMIT)

/** Quick picks for the pickers (free text is always allowed too). */
export const AI_SUGGESTIONS = ['Claude', 'ChatGPT', 'Gemini', 'Grok', 'Cursor', 'Perplexity', 'GitHub Copilot', 'Claude Code', 'Codex', 'Midjourney', 'NotebookLM', 'v0']
/** A160: the one AI picker lists AIs only; the plan is picked per AI (ai-plans.ts registry, PlanPicker). */
export const AI_LIST_SUGGESTIONS: readonly string[] = [...new Set([...AI_SUGGESTIONS, ...AI_PLANS.map((v) => v.label), 'ZCRE (지크)'])]

/**
 * Search-only aliases (not shown as their own chips): Korean and renamed names surface the AI's chip,
 * e.g. "지크" → ZCRE (지크), "windsurf" → Devin. A plan-shaped term ("claude max") also finds its AI.
 */
export const AI_SUGGESTION_ALIASES: Record<string, readonly string[]> = {
  Claude: ['클로드', 'Anthropic'],
  ChatGPT: ['챗지피티', '챗GPT', 'GPT', 'OpenAI'],
  Gemini: ['제미나이', 'Google AI', '구글 AI', 'Google One AI'],
  Grok: ['그록', 'SuperGrok', '슈퍼그록', 'X Subscription', 'xAI'],
  Cursor: ['커서'],
  Perplexity: ['퍼플렉시티'],
  'GitHub Copilot': ['Copilot', '코파일럿'],
  'Claude Code': ['클로드 코드'],
  Codex: ['코덱스'],
  Midjourney: ['미드저니'],
  NotebookLM: ['노트북LM', '노트북 LM'],
  Devin: ['데빈', 'Windsurf', '윈드서프'],
  'ZCRE (지크)': ['ZCRE', '지크'],
}

/** Case/space-insensitive key used by stack items and the subscription picker. */
const stackNorm = (s: string) => s.toLowerCase().replace(/[\s_\-·.]+/g, '')

/** True when a suggestion chip should appear for this search term (label or alias). */
export function suggestionMatches(label: string, term: string, aliases: Record<string, readonly string[]> = AI_SUGGESTION_ALIASES): boolean {
  const t = stackNorm(term)
  if (!t) return true
  if (stackNorm(label).includes(t)) return true
  const split = splitPlanLabel(term)
  if (split && stackNorm(split.label) === stackNorm(label)) return true
  return (aliases[label] ?? []).some((a) => stackNorm(a).includes(t))
}

/** catalog types that count as 스킬·플러그인·MCP (from '사용 중' tool usage) */
export const SKILL_TYPES: ReadonlyArray<string> = ['agent_skill', 'mcp_server', 'cli_tool', 'cursor_rules', 'prompt']

export const STACK_GROUP_LABEL: Record<StackGroup, string> = {
  ai: msg('활용하는 AI'),
  skills: msg('스킬·플러그인·MCP'),
}

/**
 * Clean + de-duplicate one group's items (case/space-insensitive), cap at the limit.
 * A41 dropped the per-chip visibility UI; A156 keeps a lock the item already has (the AI-list merge set one
 * where the old subscription list was stricter), so a save never makes an item more visible.
 */
export function cleanStackItems(
  items: Array<{ label: string; entryId?: string | null; visibility?: unknown; subscribed?: unknown; plan?: unknown }>,
  limit = STACK_LIMIT,
): Array<{ label: string; entryId: string | null; visibility: LinkVisibility | null; subscribed: boolean; plan: string | null }> {
  const seen = new Set<string>()
  const out: Array<{ label: string; entryId: string | null; visibility: LinkVisibility | null; subscribed: boolean; plan: string | null }> = []
  for (const it of items) {
    const label = (it.label || '').replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!label) continue
    const key = it.entryId ? `id:${it.entryId}` : `t:${stackNorm(label)}`
    if (seen.has(key) || seen.has(`t:${stackNorm(label)}`)) continue
    seen.add(key)
    seen.add(`t:${stackNorm(label)}`)
    const visibility = it.visibility === 'friends' || it.visibility === 'private' ? it.visibility : null
    const plan = cleanPlan(it.plan) ?? (it.subscribed === true ? PAID : null)
    out.push({ label, entryId: it.entryId || null, visibility, plan, subscribed: plan !== null && plan !== FREE })
    if (out.length >= limit) break
  }
  return out
}

/** Connect-wizard client → the platform badge used on profile cards. */
const CLIENT_PLATFORM: Record<string, AgentPlatform> = {
  claude_desktop: 'claude',
  claude_code: 'claude_code',
  chatgpt: 'chatgpt',
  chatgpt_desktop: 'chatgpt',
  cursor: 'cursor',
  codex: 'codex',
  grok_bot: 'grok_bot',
  custom: 'other',
}

type ConnectedLike = {
  id: string
  agentName: string
  agentModel: string | null
  brand?: string | null
  client: string | null
  lastUsedAt: string | null
  showOnProfile: boolean
  avatarUrl?: string | null
  counts: { agoraPosts: number; agoraReplies: number; feedReplies: number; likes: number }
}

/**
 * Profile agents = connected agents only (내 에이전트 is the single place to manage
 * them). Others see only agents shown on the profile, with hour-rounded activity.
 */
export function agentsFromConnected(memberId: string, connected: ConnectedLike[], own: boolean): MemberAgent[] {
  return connected
    .filter((c) => own || c.showOnProfile)
    .map((c) => ({
      id: c.id,
      name: c.agentName,
      platform: CLIENT_PLATFORM[c.client ?? ''] ?? 'other',
      model: c.agentModel ?? '',
      role: '',
      url: '',
      visibility: own ? (c.showOnProfile ? 'members' : 'private') : null,
      connected: {
        tokenId: c.id,
        lastActiveAt: own ? c.lastUsedAt : hourRounded(c.lastUsedAt),
        activityCount: c.counts.agoraPosts + c.counts.agoraReplies + c.counts.feedReplies + c.counts.likes,
        href: `/agents/${c.id}`,
        avatarUrl: c.avatarUrl ?? null,
        brand: c.brand ?? null,
      },
    }))
}

/**
 * A90: 스킬·플러그인·MCP order. Saved skills rows are free-text extras (no entry) and order
 * anchors for catalog tools marked '사용 중' (entry set). Anchors whose tool isn't in use any
 * more (or that this viewer can't see) drop out; in-use tools without an anchor come first,
 * as before A90.
 */
export function mergeSkillOrder<I extends { entry: { id: string } | null }>(saved: I[], used: I[]): I[] {
  const usedById = new Map(used.map((u) => [u.entry!.id, u]))
  const placed = new Set<string>()
  const ordered: I[] = []
  for (const s of saved) {
    if (!s.entry) ordered.push(s)
    else if (usedById.has(s.entry.id) && !placed.has(s.entry.id)) {
      ordered.push(usedById.get(s.entry.id)!)
      placed.add(s.entry.id)
    }
  }
  return [...used.filter((u) => !placed.has(u.entry!.id)), ...ordered]
}

/** A90: the skills row to save: extras as text, in-use tools as anchors; over the cap, trailing anchors go first. */
export function skillsPayload(items: Array<{ label: string; entryId: string | null; used?: boolean }>, limit = STACK_LIMIT): Array<{ label: string; entryId: string | null }> {
  const out = items.map((i) => ({ label: i.label, entryId: i.used ? i.entryId : null }))
  for (let k = out.length - 1; out.length > limit && k >= 0; k--) if (out[k].entryId) out.splice(k, 1)
  return out.slice(0, limit)
}

/** A90: '내가 쓰는 것' order — not-yet-placed first (newest first), then by position. */
export function sortUsage<T extends { created_at: string; position?: number | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const pa = a.position ?? null, pb = b.position ?? null
    if (pa === null && pb !== null) return -1
    if (pb === null && pa !== null) return 1
    if (pa !== null && pb !== null && pa !== pb) return pa - pb
    return b.created_at.localeCompare(a.created_at)
  })
}

/** Move one item in a list (reorder by drag or ‹ ›). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return list
  const next = [...list]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}

/** Visible chips + how many are folded into '+N'. */
export function chipOverflow<T>(items: T[], max: number): { shown: T[]; more: number } {
  if (items.length <= max) return { shown: items, more: 0 }
  return { shown: items.slice(0, Math.max(0, max - 1)), more: items.length - Math.max(0, max - 1) }
}

/** Round an ISO time down to the hour (others see coarse activity only). */
export function hourRounded(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  d.setUTCMinutes(0, 0, 0)
  return d.toISOString()
}
