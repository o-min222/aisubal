'use client'

import { useT } from '@/i18n/client'
import { T } from '@/i18n/t'
import { ARCHETYPES, ARCHETYPE_COPY, type Archetype, type Scores } from '@/lib/archetypes'
import { axisPoint, polygon, radarPoints, ringPolygon, strengths } from '@/lib/radar'
import { toShares } from '@/lib/card-blend'

export type RadarLayers = { survey?: Scores | null; ai?: Scores | null }

/**
 * A155: spider chart of all five archetype scores (normalized to the strongest), flat and theme-aware
 * (strokes use the site tokens). The text line below says the strongest and weakest for screen readers too.
 */
export function ArchetypeRadar({ scores, accent, compact = false, layers }: { scores: Scores; accent: string; compact?: boolean; layers?: RadarLayers }) {
  const t = useT()
  const W = 400
  const H = compact ? 250 : 270
  const cx = W / 2
  const cy = H / 2 + 6
  const r = compact ? 78 : 88
  // A158: with both parts, the survey and the agent's shapes (as shares of 10) sit under the blend on one scale
  const survey = layers ? toShares(layers.survey) : null
  const ai = layers ? toShares(layers.ai) : null
  const outer = survey || ai ? Math.max(...[scores, survey, ai].flatMap((x) => (x ? ARCHETYPES.map((a) => x[a] ?? 0) : []))) : undefined
  const pts = radarPoints(scores, cx, cy, r, outer)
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
        {survey && <polygon points={polygon(radarPoints(survey, cx, cy, r, outer))} className="pradar-layer pradar-layer-survey" />}
        {ai && <polygon points={polygon(radarPoints(ai, cx, cy, r, outer))} className="pradar-layer pradar-layer-ai" />}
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
      {(survey || ai) && (
        <p className="pradar-legend" aria-hidden>
          <span><i className="pradar-key pradar-key-blend" /><T>종합</T></span>
          {survey && <span><i className="pradar-key pradar-key-survey" /><T>설문</T></span>}
          {ai && <span><i className="pradar-key pradar-key-ai" /><T>에이전트</T></span>}
        </p>
      )}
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
