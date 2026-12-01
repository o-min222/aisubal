'use client'

import { ExternalLink } from 'lucide-react'
import { T } from '@/i18n/t'
import { useT } from '@/i18n/client'
import { ARCHETYPES, ARCHETYPE_COPY, ARCHETYPE_SOURCE, BORIS_DEFINITION, BORIS_STAGES, COMPAT, STAGE_LABEL, type Archetype, type Scores, type Stage } from '@/lib/archetypes'
import { ARCHETYPE_PROFILE } from '@/lib/archetype-profiles'
import { Mascot } from './mascot'
import { ArchetypeRadar } from './archetype-radar'

/**
 * A155/A156: what a type means. Boris Cherny's line is quoted as-is and linked; everything else (mascot, write-up,
 * stages in detail, working with each type, growth tips, compatibility) is labelled AI쓰발 해석.
 */
/** scores: draw the radar here (the test result page; the card pages draw it on the card itself) */
/** story (A162/t442u): inside the read-through card, whose hero already shows the cat, name and one-liner */
export function TypeDetail({ type, secondary = null, scores = null, story = false }: { type: Archetype; secondary?: Archetype | null; scores?: Scores | null; story?: boolean }) {
  const t = useT()
  const c = ARCHETYPE_COPY[type]
  const m = COMPAT[type]
  const p = ARCHETYPE_PROFILE[type]
  // the other four first (best match, complement, then the rest), the same type last
  const others = [m.best, m.complement, ...ARCHETYPES.filter((x) => x !== type && x !== m.best && x !== m.complement), type]
  return (
    <div className={`ptype${story ? ' ptype-story' : ''}`} style={{ '--pcard-accent': c.color } as React.CSSProperties}>
      <section className="ptype-block">
        {story ? (
          <h3 className="pstory-h"><T s="{type}는 이런 사람이에요" vars={{ type: t(c.name) }} /></h3>
        ) : (
          <>
            <div className="ptype-mascot">
              <Mascot type={type} size={112} title={t(c.name)} />
              <h2 className="ptype-title"><span className="pcard-dot" />{t(c.name)} {t(c.name) !== c.en && <span className="ptype-en">{c.en}</span>}</h2>
            </div>
            <p className="ptype-identity">{t(c.identity)}</p>
          </>
        )}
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

      <section className="ptype-block ptype-profile">
        <h3 className="pcard-label"><T>이 유형을 더 깊이</T> <span className="ptype-ours"><T>AI쓰발 해석</T></span></h3>
        <h4><T>생각하고 일하는 방식</T></h4>
        <p>{t(p.mind)}</p>
        <h4><T>강점</T></h4>
        <ul>{p.strengths.map((x) => <li key={x}>{t(x)}</li>)}</ul>
        <h4><T>놓치기 쉬운 것</T></h4>
        <ul>{p.blindSpots.map((x) => <li key={x}>{t(x)}</li>)}</ul>
        <h4><T>제품 단계별로</T></h4>
        <dl className="ptype-stage-list">
          {(['pre_pmf', 'growing', 'strong_pmf'] as Stage[]).map((st) => (
            <div key={st}><dt>{t(STAGE_LABEL[st])}</dt><dd>{t(p.stages[st])}</dd></div>
          ))}
        </dl>
        <h4><T>다른 유형과 함께 일할 때</T></h4>
        <ul className="ptype-with">
          {others.map((o) => (
            <li key={o}>
              <b><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[o].color }} />{o === type ? t('같은 {type}끼리', { type: t(ARCHETYPE_COPY[o].name) }) : t(ARCHETYPE_COPY[o].name)}</b>
              <p>{t(p.withTypes[o])}</p>
            </li>
          ))}
        </ul>
        <h4><T>성장 팁</T></h4>
        <ol>{p.growth.map((x) => <li key={x}>{t(x)}</li>)}</ol>
      </section>

      <section className="ptype-block">
        <h3 className="pcard-label">{story ? <T>잘 맞는 유형</T> : <T>잘 맞는 사람</T>} <span className="ptype-ours"><T>AI쓰발 해석</T></span></h3>
        <ul className="ptype-matches">
          <li><b><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[m.best].color }} />{t(ARCHETYPE_COPY[m.best].name)}</b> · <T>찰떡 파트너</T><p>{t(m.bestWhy)}</p></li>
          <li><b><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[m.complement].color }} />{t(ARCHETYPE_COPY[m.complement].name)}</b> · <T>보완 관계</T><p>{t(m.complementWhy)}</p></li>
        </ul>
        <p className="ptype-disclaimer"><T>유형 이름, 한 줄 정의, 단계별 구성은 Boris Cherny의 글에서 왔어요. 캐릭터, 질문, 설명, 궁합, 성장 팁은 AI쓰발이 그 글을 바탕으로 만든 해석이에요.</T></p>
      </section>
    </div>
  )
}
