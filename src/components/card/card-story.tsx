'use client'

import { Bot } from 'lucide-react'
import { UserAvatar } from '@/components/user-avatar'
import { PlanText } from '@/components/profile/plan-picker'
import { T } from '@/i18n/t'
import { useT } from '@/i18n/client'
import { ARCHETYPES, ARCHETYPE_COPY } from '@/lib/archetypes'
import { BASIS_LABEL } from '@/lib/card-blend'
import { CONFIDENCE_LABEL } from '@/lib/card-diagnosis'
import type { PublicCard } from '@/lib/data/cards'
import { ArchetypeRadar } from './archetype-radar'
import { ChemistryList } from './chemistry-list'
import { Mascot } from './mascot'
import { TypeDetail } from './type-detail'

/**
 * A162 → t442u: the card as one read-through story, everything expanded: hero (cat, type, one-liner) → radar with
 * strongest/weakest → the full write-up → agent assessments → AI with plans → 잘 맞는 사람 → `end` (the owner's
 * 공유하기, or the visitor's "나는 무슨 유형일까?"). No sticky share at the top: the share comes after the reading.
 * Same markup on /me/card (and the survey result, which lands there) and the public /card page.
 */
export function CardStory({ card, owner, end }: { card: PublicCard; owner: boolean; end: React.ReactNode }) {
  const t = useT()
  const name = card.name ?? t('AI쓰발 멤버')
  const a = card.archetype
  const copy = a ? ARCHETYPE_COPY[a.primary] : null
  const agents = a?.agents ?? []
  return (
    <article className="pstory" style={copy ? ({ '--pcard-accent': copy.color } as React.CSSProperties) : undefined}>
      <header className="pcard-head">
        <UserAvatar id={card.memberId} name={name} avatarUrl={card.avatarUrl} size="sm" />
        <div className="pcard-who">
          <p className="pcard-name">{name}</p>
          {card.handle && <p className="pcard-handle">@{card.handle}</p>}
        </div>
        <span className="pcard-site">AI쓰발</span>
      </header>

      {a && copy ? (
        <>
          <section className="pres-hero">
            <Mascot type={a.primary} size={132} title={t(copy.name)} />
            <h2 className="pres-type">
              <span className="pcard-dot" />
              {t(copy.name)}
              {t(copy.name) !== copy.en && <span className="pres-en">{copy.en}</span>}
            </h2>
            {a.secondary && <p className="pres-second"><T s="+ {type} 성향도 있어요" vars={{ type: t(ARCHETYPE_COPY[a.secondary].name) }} /></p>}
            <p className="pres-identity">{t(copy.identity)}</p>
          </section>

          <section className="pstory-sec pstory-radar">
            <ArchetypeRadar scores={a.scores} accent={copy.color} layers={a.basis === 'both' ? { survey: a.surveyScores, ai: a.aiScores } : undefined} />
            <p className="pres-basis">
              {a.basis !== 'survey' && <Bot className="w-3.5 h-3.5" />}
              {t(BASIS_LABEL[a.basis])}
              {agents.length > 0 && <> · <T s="에이전트 {n}개 진단 반영" vars={{ n: String(agents.length) }} /></>}
            </p>
          </section>

          <section className="pstory-sec">
            <TypeDetail type={a.primary} secondary={a.secondary} story />
          </section>

          {agents.length > 0 && (
            <section className="pstory-sec">
              <h3 className="pstory-h"><T>에이전트들의 평가</T></h3>
              <ul className="pstory-agents">
                {agents.map((g) => {
                  const c = ARCHETYPE_COPY[g.primary]
                  return (
                    <li key={g.key} style={{ '--pcard-accent': c.color } as React.CSSProperties}>
                      <div className="pstory-agent-top">
                        <Mascot type={g.primary} size={36} />
                        <p><b>{g.name}</b> <span className="pagent-type">{t(c.name)}{g.secondary && ` + ${t(ARCHETYPE_COPY[g.secondary].name)}`}</span>{g.confidence && <small> · {t(CONFIDENCE_LABEL[g.confidence])}</small>}</p>
                      </div>
                      <p className="pagent-scores">{ARCHETYPES.map((x) => <span key={x} className={x === g.primary ? 'is-top' : undefined}>{t(ARCHETYPE_COPY[x].name)} {g.scores[x]}</span>)}</p>
                      {g.evidence && g.evidence.length > 0 && <ul className="pdraft-evidence">{g.evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </>
      ) : (
        <section className="pcard-type pcard-type-empty">
          <p className="pcard-identity"><T>아직 AI 유형 검사를 하지 않았어요</T></p>
        </section>
      )}

      {card.stack.length > 0 && (
        <section className="pstory-sec">
          <h3 className="pstory-h"><T>쓰는 AI</T></h3>
          <ul className="pcard-chips">
            {card.stack.map((s) => (
              <li key={s.label} className={`pcard-chip${s.plan ? ' has-plan' : ''}`}>
                {s.label}
                {s.plan ? <PlanText plan={s.plan} t={t} /> : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {a && (owner || card.chemistry.length > 0) && (
        <section className="pstory-sec">
          <h3 className="pstory-h">{owner ? <T>잘 맞는 사람</T> : <T s="{name}님과 잘 맞는 사람" vars={{ name }} />}</h3>
          <ChemistryList me={a.primary} people={card.chemistry} owner={owner} />
        </section>
      )}

      <section className="pstory-end">{end}</section>

      <footer className="pcard-foot"><T>Boris Cherny가 말한 제품 조직의 5가지 원형 기반</T></footer>
    </article>
  )
}
