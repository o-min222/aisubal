'use client'

import { Bot } from 'lucide-react'
import { UserAvatar } from '@/components/user-avatar'
import { PlanText } from '@/components/profile/plan-picker'
import { T } from '@/i18n/t'
import { useT } from '@/i18n/client'
import { ARCHETYPE_COPY } from '@/lib/archetypes'
import { BASIS_LABEL } from '@/lib/card-blend'
import type { PublicCard } from '@/lib/data/cards'
import { ArchetypeRadar } from './archetype-radar'
import { Mascot } from './mascot'

/**
 * A155 → A162 (t439u): the card leads with the result: cat, type, one line, radar, a short description. Then the
 * AI list with plans (always on the card, t440u) and the agents whose diagnoses are in the type (t438u/t440u).
 * Same markup on the public /card page and /me/card; the OG image redraws it.
 */
export function ProfileCard({ card, action }: { card: PublicCard; /** A162: the 공유하기 button, right under the result */ action?: React.ReactNode }) {
  const t = useT()
  const name = card.name ?? t('AI쓰발 멤버')
  const a = card.archetype
  const copy = a ? ARCHETYPE_COPY[a.primary] : null
  const agents = a?.agents ?? []
  return (
    <article className="pcard pcard-result" style={copy ? ({ '--pcard-accent': copy.color } as React.CSSProperties) : undefined}>
      <header className="pcard-head">
        <UserAvatar id={card.memberId} name={name} avatarUrl={card.avatarUrl} size="sm" />
        <div className="pcard-who">
          <p className="pcard-name">{name}</p>
          {card.handle && <p className="pcard-handle">@{card.handle}</p>}
        </div>
        <span className="pcard-site">AI쓰발</span>
      </header>

      {a && copy ? (
        <section className="pres-hero">
          <div className="pres-top">
            <Mascot type={a.primary} size={112} title={t(copy.name)} />
            <div className="pres-top-text">
              <h2 className="pres-type">
                <span className="pcard-dot" />
                {t(copy.name)}
                {t(copy.name) !== copy.en && <span className="pres-en">{copy.en}</span>}
              </h2>
              {a.secondary && <p className="pres-second"><T s="+ {type} 성향도 있어요" vars={{ type: t(ARCHETYPE_COPY[a.secondary].name) }} /></p>}
              <p className="pres-identity">{t(copy.identity)}</p>
            </div>
          </div>
          <div className="pres-radar">
            <ArchetypeRadar scores={a.scores} accent={copy.color} compact layers={a.basis === 'both' ? { survey: a.surveyScores, ai: a.aiScores } : undefined} />
          </div>
          <p className="pres-desc">{t(copy.description)}</p>
          <p className="pres-basis">
            {a.basis !== 'survey' && <Bot className="w-3.5 h-3.5" />}
            {t(BASIS_LABEL[a.basis])}
            {agents.length > 0 && <> · <T s="에이전트 {n}개 진단 반영" vars={{ n: String(agents.length) }} /></>}
          </p>
        </section>
      ) : (
        <section className="pcard-type pcard-type-empty">
          <p className="pcard-identity"><T>아직 유형 테스트를 하지 않았어요</T></p>
        </section>
      )}
      {action && <div className="pres-action">{action}</div>}

      {agents.length > 0 && (
        <section className="pcard-section">
          <h3 className="pcard-label"><T>에이전트들의 평가</T></h3>
          <ul className="pres-agents">
            {agents.map((g) => (
              <li key={g.key} style={{ '--pcard-accent': ARCHETYPE_COPY[g.primary].color } as React.CSSProperties}>
                <Mascot type={g.primary} size={28} />
                <span className="pres-agent-name">{g.name}</span>
                <span className="pres-agent-type">{t(ARCHETYPE_COPY[g.primary].name)}</span>
              </li>
            ))}
          </ul>
          {agents.some((g) => g.evidence?.length) && (
            <ul className="psource-evidence">{agents.flatMap((g) => (g.evidence ?? []).slice(0, 2).map((e) => <li key={`${g.key}:${e}`}>{e}</li>)).slice(0, 4)}</ul>
          )}
        </section>
      )}

      {card.stack.length > 0 && (
        <section className="pcard-section">
          <h3 className="pcard-label"><T>쓰는 AI</T></h3>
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

      <footer className="pcard-foot"><T>Boris Cherny가 말한 제품 조직의 5가지 원형 기반</T></footer>
    </article>
  )
}
