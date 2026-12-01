import { AI_LIMIT } from '@/lib/profile-stack'

export type ToolItem = { label: string; subscribed: boolean }

/** A156: the survey's tools answer → [{label, subscribed}] (null = leave the profile list alone). Pure: unit-tested. */
export function toolItems(v: unknown): ToolItem[] | null | 'invalid' {
  if (v == null) return null
  if (!Array.isArray(v) || v.length > AI_LIMIT) return 'invalid'
  const seen = new Set<string>()
  const out: ToolItem[] = []
  for (const x of v) {
    const r = x as { label?: unknown; subscribed?: unknown } | null
    const label = typeof r?.label === 'string' ? r.label.replace(/\s+/g, ' ').trim() : ''
    if (!label || label.length > 60) return 'invalid'
    if (seen.has(label.toLowerCase())) continue
    seen.add(label.toLowerCase())
    out.push({ label, subscribed: r?.subscribed === true })
  }
  return out
}

/** signup carry-over: keep what is there, append new names; subscribed if either side says so */
export function mergeToolItems(current: ToolItem[], add: ToolItem[]): ToolItem[] {
  const out = current.map((i) => ({ ...i }))
  for (const a of add) {
    const hit = out.find((i) => i.label.toLowerCase() === a.label.toLowerCase())
    if (hit) hit.subscribed = hit.subscribed || a.subscribed
    else if (out.length < AI_LIMIT) out.push({ ...a })
  }
  return out
}
