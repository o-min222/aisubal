'use client'

import { UserAvatar } from '@/components/user-avatar'
import { PlanText } from '@/components/profile/plan-picker'
import { T } from '@/i18n/t'
import { useT } from '@/i18n/client'
import { ARCHETYPE_COPY, COMPAT } from '@/lib/archetypes'
import type { PublicCard } from '@/lib/data/cards'
import { ArchetypeRadar } from './archetype-radar'
import { Mascot } from './mascot'
import { ResultSource } from './agent-diagnose'

/**
 * A155: the shareable profile card — flat and minimal (Threads / LinkedIn style). Same markup on the
 * public /card page, the owner's /me/card preview, and (re-drawn) in the OG image.
 */
export function ProfileCard({ card }: { card: PublicCard }) {
  const t = useT()
  const name = card.name ?? t('AI쓰발 멤버')
  const a = card.archetype
  const copy = a ? ARCHETYPE_COPY[a.primary] : null
  // A156: one AI list; a 구독 badge on the items they pay for
  const stack = card.stack
  return (
    <article className="pcard" style={copy ? ({ '--pcard-accent': copy.color } as React.CSSProperties) : undefined}>
      <header className="pcard-head">
        <UserAvatar id={card.memberId} name={name} avatarUrl={card.avatarUrl} size="lg" />
        <div className="pcard-who">
          <p className="pcard-name">{name}</p>
          {card.handle && <p className="pcard-handle">@{card.handle}</p>}
        </div>
        <span className="pcard-site">AI쓰발</span>
      </header>

      {a && copy ? (
        <section className="pcard-type pcard-type-mascot">
          <Mascot type={a.primary} size={88} title={t(copy.name)} />
          <div>
          <p className="pcard-badge">
            <span className="pcard-dot" />
            {t(copy.name)}
            {a.secondary && <span className="pcard-badge-sub">+ {t(ARCHETYPE_COPY[a.secondary].name)}</span>}
          </p>
          <p className="pcard-identity">{t(copy.identity)}</p>
          {/* A158: survey, agent diagnosis, or both blended; the evidence only arrives here when the owner shows it */}
          <ResultSource archetype={a} evidence={a.evidence} />
          </div>
        </section>
      ) : (
        <section className="pcard-type pcard-type-empty">
          <p className="pcard-identity"><T>아직 유형 테스트를 하지 않았어요</T></p>
        </section>
      )}

      {a && copy && (
        <section className="pcard-section">
          <h3 className="pcard-label"><T>성향</T></h3>
          <ArchetypeRadar scores={a.scores} accent={copy.color} compact layers={a.basis === 'both' ? { survey: a.surveyScores, ai: a.aiScores } : undefined} />
        </section>
      )}

      {stack.length > 0 && (
        <section className="pcard-section">
          <h3 className="pcard-label"><T>쓰는 AI</T></h3>
          <ul className="pcard-chips">
            {stack.map((s) => (
              <li key={s.label} className={`pcard-chip${s.subscribed ? ' pcard-chip-sub' : ''}`}>
                {s.label}
                {s.plan ? <PlanText plan={s.plan} t={t} /> : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {a && (
        <section className="pcard-section">
          <h3 className="pcard-label"><T>잘 맞는 유형</T></h3>
          <p className="pcard-match">
            <span><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[COMPAT[a.primary].best].color }} />{t(ARCHETYPE_COPY[COMPAT[a.primary].best].name)} <small><T>찰떡 파트너</T></small></span>
            <span><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[COMPAT[a.primary].complement].color }} />{t(ARCHETYPE_COPY[COMPAT[a.primary].complement].name)} <small><T>보완 관계</T></small></span>
          </p>
        </section>
      )}

      <footer className="pcard-foot"><T>Boris Cherny가 말한 제품 조직의 5가지 원형 기반</T></footer>
    </article>
  )
}
