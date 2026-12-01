import { ARCHETYPES, QUESTION_COUNT, type Archetype, type Scores } from '@/lib/archetypes'

/**
 * A155 radar: the five archetype scores on five axes (Prototyper at the top, clockwise in Boris
 * Cherny's order). Pure geometry so the web SVG and the next/og image draw the same shape.
 * Each axis is normalized to the strongest score (strongest = the outer ring).
 */
export type RadarPoint = { type: Archetype; x: number; y: number; value: number; score: number }

const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / ARCHETYPES.length

export function axisPoint(i: number, cx: number, cy: number, r: number) {
  return { x: cx + r * Math.cos(angle(i)), y: cy + r * Math.sin(angle(i)) }
}

/** max: the outer ring's value (A158: a shared one when the survey / AI layers are drawn on the same chart) */
export function radarPoints(scores: Scores, cx: number, cy: number, r: number, outer?: number): RadarPoint[] {
  const max = outer ?? Math.max(...ARCHETYPES.map((a) => scores[a] ?? 0))
  return ARCHETYPES.map((type, i) => {
    const score = scores[type] ?? 0
    // a small floor keeps a zero axis visible as a point near the centre, not a collapsed line
    const value = max > 0 ? score / max : 0
    const p = axisPoint(i, cx, cy, r * Math.max(value, 0.06))
    return { type, x: p.x, y: p.y, value, score }
  })
}

export const polygon = (pts: { x: number; y: number }[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

export function ringPolygon(cx: number, cy: number, r: number) {
  return polygon(ARCHETYPES.map((_, i) => axisPoint(i, cx, cy, r)))
}

/** strongest / weakest (ties kept), for the text next to the chart */
export function strengths(scores: Scores): { strongest: Archetype[]; weakest: Archetype[]; max: number; min: number; total: number } {
  const vals = ARCHETYPES.map((a) => scores[a] ?? 0)
  const max = Math.max(...vals)
  const min = Math.min(...vals)
  return { strongest: ARCHETYPES.filter((a) => (scores[a] ?? 0) === max), weakest: ARCHETYPES.filter((a) => (scores[a] ?? 0) === min), max, min, total: QUESTION_COUNT }
}
