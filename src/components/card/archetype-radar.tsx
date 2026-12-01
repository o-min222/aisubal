'use client'

import { useT } from '@/i18n/client'
import { ARCHETYPES, ARCHETYPE_COPY, type Archetype, type Scores } from '@/lib/archetypes'
import { axisPoint, polygon, radarPoints, ringPolygon, strengths } from '@/lib/radar'

/**
 * A155: spider chart of all five archetype scores (normalized to the strongest), flat and theme-aware
 * (strokes use the site tokens). The text line below says the strongest and weakest for screen readers too.
 */
export function ArchetypeRadar({ scores, accent, compact = false }: { scores: Scores; accent: string; compact?: boolean }) {
  const t = useT()
  const W = 400
  const H = compact ? 250 : 270
  const cx = W / 2
  const cy = H / 2 + 6
  const r = compact ? 78 : 88
  const pts = radarPoints(scores, cx, cy, r)
  const s = strengths(scores)
  const name = (a: Archetype) => t(ARCHETYPE_COPY[a].name)
  const label = ARCHETYPES.map((a) => `${name(a)} ${scores[a] ?? 0}/${s.total}`).join(', ')
  return (
    <figure className={`pradar${compact ? ' pradar-compact' : ''}`} style={{ '--pcard-accent': accent } as React.CSSProperties}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="pradar-svg">
        {[1, 2 / 3, 1 / 3].map((k) => <polygon key={k} points={ringPolygon(cx, cy, r * k)} className="pradar-ring" />)}
        {ARCHETYPES.map((a, i) => {
          const p = axisPoint(i, cx, cy, r)
          return <line key={a} x1={cx} y1={cy} x2={p.x} y2={p.y} className="pradar-axis" />
        })}
        <polygon points={polygon(pts)} className="pradar-shape" />
        {pts.map((p) => <circle key={p.type} cx={p.x} cy={p.y} r={3} className="pradar-dot" />)}
        {ARCHETYPES.map((a, i) => {
          const p = axisPoint(i, cx, cy, r + 18)
          const anchor = Math.abs(p.x - cx) < 4 ? 'middle' : p.x > cx ? 'start' : 'end'
          const strong = s.max > s.min && s.strongest.includes(a)
          return (
            <text key={a} x={p.x} y={i === 0 ? p.y - 2 : p.y + 4} textAnchor={anchor} className={`pradar-label${strong ? ' is-strong' : ''}`}>
              {name(a)} <tspan className="pradar-score">{scores[a] ?? 0}</tspan>
            </text>
          )
        })}
      </svg>
      <figcaption className="pradar-caption">
        {s.max === s.min
          ? t('다섯 성향이 고르게 나왔어요 (모두 {max}/{total})', { max: String(s.max), total: String(s.total) })
          : t('가장 강한 성향: {strong} ({max}/{total}) · 가장 약한 성향: {weak} ({min}/{total})', {
              strong: s.strongest.map(name).join(', '),
              weak: s.weakest.map(name).join(', '),
              max: String(s.max), min: String(s.min), total: String(s.total),
            })}
      </figcaption>
    </figure>
  )
}
