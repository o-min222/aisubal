'use client'

import { ExternalLink } from 'lucide-react'
import { T } from '@/i18n/t'
import { useT } from '@/i18n/client'
import { ARCHETYPE_COPY, ARCHETYPE_SOURCE, BORIS_DEFINITION, BORIS_STAGES, COMPAT, STAGE_LABEL, type Archetype, type Scores } from '@/lib/archetypes'
import { ArchetypeRadar } from './archetype-radar'

/** A155: what a type means. Boris Cherny's line is quoted as-is and linked; everything else is labelled as ours. */
/** scores: draw the radar here (the test result page; the card pages draw it on the card itself) */
export function TypeDetail({ type, secondary = null, scores = null }: { type: Archetype; secondary?: Archetype | null; scores?: Scores | null }) {
  const t = useT()
  const c = ARCHETYPE_COPY[type]
  const m = COMPAT[type]
  return (
    <div className="ptype" style={{ '--pcard-accent': c.color } as React.CSSProperties}>
      <section className="ptype-block">
        <h2 className="ptype-title"><span className="pcard-dot" />{t(c.name)} {t(c.name) !== c.en && <span className="ptype-en">{c.en}</span>}</h2>
        <p className="ptype-identity">{t(c.identity)}</p>
        {scores && <ArchetypeRadar scores={scores} accent={c.color} />}
        <p className="ptype-desc">{t(c.description)}</p>
        <ul className="ptype-strengths">{c.strengths.map((s) => <li key={s}>{t(s)}</li>)}</ul>
        {secondary && (
          <p className="ptype-secondary"><T s="두 번째로 강한 유형은 {type}이에요. Boris Cherny도 많은 사람이 두세 가지 역할을 함께 한다고 말해요." vars={{ type: t(ARCHETYPE_COPY[secondary].name) }} /></p>
        )}
      </section>

      <section className="ptype-block ptype-source">
        <h3 className="pcard-label"><T>Boris Cherny의 정의</T></h3>
        <blockquote className="ptype-quote" lang="en">“{c.en}: {BORIS_DEFINITION[type]}”</blockquote>
        <p className="ptype-translation"><T>우리말 풀이</T>: {t(c.translation)}</p>
        <p className="ptype-stages"><T>그가 꼽은, 이 유형이 필요한 팀</T>: {BORIS_STAGES[type].map((s) => (s.some ? t('{stage} (일부)', { stage: t(STAGE_LABEL[s.stage]) }) : t(STAGE_LABEL[s.stage]))).join(' · ')}</p>
        <a className="text-link ptype-link" href={ARCHETYPE_SOURCE.url} target="_blank" rel="noreferrer">
          <T>원문 보기 (X, 2026년 6월)</T> <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </section>

      <section className="ptype-block">
        <h3 className="pcard-label"><T>잘 맞는 사람</T> <span className="ptype-ours"><T>AI쓰발 해석</T></span></h3>
        <ul className="ptype-matches">
          <li><b><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[m.best].color }} />{t(ARCHETYPE_COPY[m.best].name)}</b> · <T>찰떡 파트너</T><p>{t(m.bestWhy)}</p></li>
          <li><b><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[m.complement].color }} />{t(ARCHETYPE_COPY[m.complement].name)}</b> · <T>보완 관계</T><p>{t(m.complementWhy)}</p></li>
        </ul>
        <p className="ptype-disclaimer"><T>유형 이름과 정의는 Boris Cherny의 글에서 왔고, 질문·설명·궁합은 AI쓰발이 그 글을 바탕으로 만든 해석이에요.</T></p>
      </section>
    </div>
  )
}
