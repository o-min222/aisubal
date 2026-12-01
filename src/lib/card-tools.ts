import { AI_LIMIT } from '@/lib/profile-stack'
import { FREE, PAID, normalizePlanItem, splitPlanLabel } from '@/lib/ai-plans'

/** A160: plan = free | paid | a plan name (ai-plans.ts); subscribed is derived (a plan other than free) */
export type ToolItem = { label: string; subscribed: boolean; plan?: string | null }

/** A156/A160: the survey's tools answer → [{label, plan, subscribed}] (null = leave the profile list alone); legacy {label, subscribed} and plan-as-label ('Claude Max') still work. Pure: unit-tested. */
export function toolItems(v: unknown): ToolItem[] | null | 'invalid' {
  if (v == null) return null
  if (!Array.isArray(v) || v.length > AI_LIMIT) return 'invalid'
  const seen = new Set<string>()
  const out: ToolItem[] = []
  for (const x of v) {
    const r = x as { label?: unknown; subscribed?: unknown; plan?: unknown } | null
    const raw = typeof r?.label === 'string' ? r.label.replace(/\s+/g, ' ').trim() : ''
    if (!raw || raw.length > 60) return 'invalid'
    if (r?.plan != null && typeof r.plan !== 'string') return 'invalid'
    const n = normalizePlanItem({ label: raw, plan: r?.plan, subscribed: r?.subscribed })
    const hit = out.find((o) => o.label.toLowerCase() === n.label.toLowerCase())
    if (hit) {
      // a duplicate fills an empty plan; a named plan ('Max') beats a bare 'paid'
      if (n.plan && (!hit.plan || (hit.plan === PAID && n.plan !== FREE))) Object.assign(hit, { plan: n.plan, subscribed: n.subscribed })
      continue
    }
    if (seen.has(n.label.toLowerCase())) continue
    seen.add(n.label.toLowerCase())
    // no plan given (a legacy {label, subscribed}): leave plan out so the server keeps a plan already chosen
    out.push(r?.plan !== undefined || splitPlanLabel(raw) ? n : { label: n.label, subscribed: r?.subscribed === true })
  }
  return out
}

/** signup carry-over: keep what is there, append new names; a plan already set wins, a new one fills an empty slot */
export function mergeToolItems(current: ToolItem[], add: ToolItem[]): ToolItem[] {
  const out = current.map((i) => ({ ...i }))
  for (const a of add) {
    const hit = out.find((i) => i.label.toLowerCase() === a.label.toLowerCase())
    if (hit) {
      hit.subscribed = hit.subscribed || a.subscribed
      const plan = hit.plan ?? a.plan
      if (plan !== undefined) hit.plan = plan
    }
    else if (out.length < AI_LIMIT) out.push({ ...a })
  }
  return out
}
