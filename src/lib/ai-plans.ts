/**
 * A160 (Colin, t433u): each AI on the profile list can carry the plan its owner is on, picked from one registry,
 * instead of a 구독 중 toggle. Names checked on the vendors' pricing pages on 1 Dec 2026 (KST); still-active older
 * plans are kept so grandfathered subscribers can pick theirs. 'free' and 'paid' are reserved ids (shown as 무료 / 유료);
 * anything else is the plan's own name (기타 = typed by the member). Pure.
 */
import { msg } from '@/i18n/translate'

export type AiVendor = { label: string; aliases: string[]; plans: string[]; legacy?: string[] }

export const AI_PLANS: AiVendor[] = [
  // chatgpt.com/pricing: Free, Go, Plus, Pro (Pro 100 / 200 / 500)
  { label: 'ChatGPT', aliases: ['ChatGPT', 'OpenAI'], plans: ['Go', 'Plus', 'Pro 100', 'Pro 200', 'Pro 500'], legacy: ['Pro'] },
  // claude.com/pricing: Free, Pro, Max, Ultra (Max 5x → Max, Max 20x → Ultra on 30 Oct 2026)
  { label: 'Claude', aliases: ['Claude', 'Anthropic'], plans: ['Pro', 'Max', 'Ultra'], legacy: ['Max 5x', 'Max 20x'] },
  // gemini.google/subscriptions: Google AI Plus, Pro, Ultra (5x / 20x)
  { label: 'Gemini', aliases: ['Gemini', 'Google AI', 'Google One AI'], plans: ['Plus', 'Pro', 'Ultra 5x', 'Ultra 20x'], legacy: ['Ultra'] },
  // x.ai/pricing: The X Subscription (Grok + Cursor + X) Plus, Premium, Super, Ultra; SuperGrok still runs for existing subscribers
  { label: 'Grok', aliases: ['Grok', 'X Subscription', 'xAI'], plans: ['Plus', 'Premium', 'Super', 'Ultra'], legacy: ['SuperGrok', 'SuperGrok Heavy'] },
  // cursor.com/pricing: on The X Subscription (Plus, Premium, Super, Ultra); legacy Pro, Pro+
  { label: 'Cursor', aliases: ['Cursor'], plans: ['Plus', 'Premium', 'Super', 'Ultra'], legacy: ['Pro', 'Pro+'] },
  // perplexity.ai/pro: Pro, Max
  { label: 'Perplexity', aliases: ['Perplexity'], plans: ['Pro', 'Max'] },
  // github.com/features/copilot/plans: Free, Pro, Pro+, Max
  { label: 'GitHub Copilot', aliases: ['GitHub Copilot', 'Copilot'], plans: ['Pro', 'Pro+', 'Max'] },
  { label: 'Midjourney', aliases: ['Midjourney'], plans: ['Basic', 'Standard', 'Pro', 'Mega'] },
  { label: 'Devin', aliases: ['Devin'], plans: ['Pro', 'Max'] },
]

/** plan names that were used as an AI's whole label */
const STANDALONE = ['SuperGrok', 'SuperGrok Heavy']

export const FREE = 'free'
export const PAID = 'paid'
export const PLAN_MAX = 30
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const vendorOf = (label: string | null | undefined) => (label ? AI_PLANS.find((v) => v.aliases.some((a) => same(a, label)) || same(v.label, label)) ?? null : null)

/** what the picker offers for this AI: 무료, the vendor's plans (current first), then 유료 (any paid plan) for unknown AIs; 기타 is always free text */
export function planOptions(label: string): string[] {
  const v = vendorOf(label)
  return v ? [FREE, ...v.plans, ...(v.legacy ?? [])] : [FREE, PAID]
}

/** an old plan-as-label item ('Claude Ultra', 'Google AI Pro', 'SuperGrok', 'X Subscription Premium') → {label, plan} */
export function splitPlanLabel(label: string): { label: string; plan: string } | null {
  const l = label.replace(/\s+/g, ' ').trim()
  for (const v of AI_PLANS) {
    for (const a of [...v.aliases].sort((x, y) => y.length - x.length)) {
      for (const p of [...v.plans, ...(v.legacy ?? [])].sort((x, y) => y.length - x.length)) {
        if (same(`${a} ${p}`, l)) return { label: v.label, plan: p }
      }
    }
    // the legacy Grok plans were named on their own
    for (const p of STANDALONE) if (same(p, l) && v.legacy?.includes(p)) return { label: v.label, plan: p }
  }
  return null
}

/** a plan as stored: null (none chosen), 'free', 'paid' or a name; anything else is cut to PLAN_MAX */
export function cleanPlan(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.replace(/\s+/g, ' ').trim()
  if (!s) return null
  if (same(s, FREE) || s === '무료') return FREE
  if (same(s, PAID) || s === '유료') return PAID
  return [...s].slice(0, PLAN_MAX).join('')
}

export type PlanItem = { label: string; plan: string | null; subscribed: boolean }

/**
 * Any incoming AI item (new {label, plan}, legacy {label, subscribed}, or a plan-as-label) → {label, plan, subscribed}.
 * subscribed is derived: a plan other than 무료. A legacy subscribed: true with no plan becomes 유료.
 */
export function normalizePlanItem(x: { label: string; plan?: unknown; subscribed?: unknown }): PlanItem {
  const split = splitPlanLabel(x.label)
  const label = split?.label ?? x.label.replace(/\s+/g, ' ').trim()
  let plan = cleanPlan(x.plan)
  if (!plan && split) plan = split.plan
  if (!plan && x.subscribed === true) plan = PAID
  return { label, plan, subscribed: plan !== null && plan !== FREE }
}

/** merge a list after normalizing (two items that become one AI keep the first, with the more specific plan) */
export function normalizePlanItems<T extends { label: string; plan?: unknown; subscribed?: unknown }>(items: T[]): (T & PlanItem)[] {
  const out: (T & PlanItem)[] = []
  for (const x of items) {
    const n = normalizePlanItem(x)
    const hit = out.find((o) => same(o.label, n.label))
    if (hit) {
      if (!hit.plan || (hit.plan === PAID && n.plan && n.plan !== FREE)) Object.assign(hit, { plan: n.plan, subscribed: n.subscribed })
      continue
    }
    out.push({ ...x, ...n })
  }
  return out
}

/** the chip's short plan text ('Plus', '무료', '유료'); translate with t */
export const PLAN_LABEL: Record<string, string> = { [FREE]: msg('무료'), [PAID]: msg('유료') }
export const planText = (plan: string | null | undefined, t: (s: string) => string) => (!plan ? null : PLAN_LABEL[plan] ? t(PLAN_LABEL[plan]) : plan)

/** legacy plan-as-label → (label, plan) pairs, for the 0174 backfill (tests keep the SQL in step) */
export function legacyPlanLabels(): Array<[string, string, string]> {
  const rows: Array<[string, string, string]> = []
  for (const v of AI_PLANS) {
    for (const a of v.aliases) for (const p of [...v.plans, ...(v.legacy ?? [])]) rows.push([`${a} ${p}`, v.label, p])
    for (const p of STANDALONE) if (v.legacy?.includes(p)) rows.push([p, v.label, p])
  }
  return rows
}
