'use client'

import { useState } from 'react'
import { PlanText } from '@/components/profile/plan-picker'
import Link from 'next/link'
import { toast } from 'sonner'
import { Bot, Check, Copy, Plug, Sparkles, Trash2, Undo2 } from 'lucide-react'
import { T } from '@/i18n/t'
import { tn, useLocale, useT } from '@/i18n/client'
import { ARCHETYPES, ARCHETYPE_COPY } from '@/lib/archetypes'
import { CONFIDENCE_LABEL, DIAGNOSE_PROMPT, MCP_CONNECT_HREF, type CardDiagnosis } from '@/lib/card-diagnosis'
import type { AiListItem } from '@/lib/data/profile-stack'
import type { CardAgents, CardArchetype, DiagnosisRequest, OwnerCard } from '@/lib/data/cards'
import { ArchetypeRadar } from './archetype-radar'
import { Mascot } from './mascot'

/** the copyable prompt (fallback when the member wants to ask an agent by hand, or one without a request inbox) */
function PromptCopy() {
  const locale = useLocale()
  const prompt = DIAGNOSE_PROMPT[locale === 'en' ? 'en' : 'ko']
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      toast.success(tn('프롬프트를 복사했어요. 연결한 에이전트에게 붙여 넣으세요'))
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(tn('복사하지 못했어요. 직접 선택해서 복사해 주세요.'))
    }
  }
  return (
    <div className="pdiag-prompt">
      <p>{prompt}</p>
      <button type="button" className="btn btn-secondary btn-sm min-h-[36px] rounded-full" onClick={() => void copy()}>
        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? <T>복사됨</T> : <T>프롬프트 복사</T>}
      </button>
    </div>
  )
}

/**
 * A157/A158: the agent path to a (more accurate) type. The survey alone is always a full result; this is the optional
 * extra: an agent the member registered reads how they actually work with AI, and its diagnosis is blended 50/50
 * with the survey. Guests → join; members without a ready agent → register one; with one → a single button that
 * leaves a request their agent picks up (agora_heartbeat / profile_card_get, or a webhook wake) and applies directly.
 * The copyable prompt stays as a fallback.
 */
export function AgentDiagnose({ signedIn, joinHref, compact = false, agents, request, hasAi = false, onCard }: {
  signedIn: boolean
  joinHref?: string
  compact?: boolean
  agents?: CardAgents | null
  request?: DiagnosisRequest | null
  /** the card already has an agent diagnosis in it (the button then asks for a fresh one) */
  hasAi?: boolean
  onCard?: (card: OwnerCard) => void
}) {
  const [req, setReq] = useState<DiagnosisRequest | null>(request ?? null)
  const [busy, setBusy] = useState(false)
  const list = agents?.list ?? []
  const ready = (agents?.ready ?? 0) > 0
  // A162 (t438u): ask every ready agent, or only the ones picked
  const [picked, setPicked] = useState<string[]>(() => list.map((x) => x.id))
  const allPicked = picked.length === list.length
  const names = (req?.tokenIds ? list.filter((x) => req.tokenIds!.includes(x.id)) : list).map((x) => x.name)
  const who = names.length ? names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '') : (agents?.names.slice(0, 2).join(', ') || 'Agent')
  const act = async (method: 'POST' | 'DELETE') => {
    setBusy(true)
    const body = method === 'POST' && list.length > 1 && !allPicked ? JSON.stringify({ tokenIds: picked }) : undefined
    const res = await fetch('/api/card/diagnosis/request', { method, ...(body ? { headers: { 'content-type': 'application/json' }, body } : {}) }).catch(() => null)
    const d = res ? ((await res.json().catch(() => null)) as { card?: OwnerCard; error?: string } | null) : null
    setBusy(false)
    if (!d?.card) return toast.error(d?.error ?? tn('요청하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    setReq(d.card.request)
    toast.success(method === 'POST' ? tn('에이전트에게 유형 평가를 요청했어요') : tn('요청을 취소했어요'))
    onCard?.(d.card)
  }
  return (
    <section className={`pdiag${compact ? ' pdiag-compact' : ''}`} aria-labelledby="pdiag-title">
      <h2 id="pdiag-title" className="pdiag-title"><Sparkles className="w-4 h-4" /> {hasAi ? <T>에이전트 평가 새로 받기</T> : <T>에이전트로 더 정확하게</T>}</h2>
      <p className="pdiag-sub"><T>내 에이전트가 지금까지의 대화와 AI 활용 방식을 모두 돌아보고 유형 평가를 도와줘요. 설문을 대신 푸는 게 아니라, 실제로 일한 방식을 근거로 유형마다 점수를 매겨요. 여러 에이전트의 평가는 평균을 내고, 설문 결과와 반반 합쳐 최종 유형을 정해요.</T></p>
      {!signedIn ? (
        <Link href={joinHref ?? '/join?from=card'} className="btn btn-secondary min-h-[44px] rounded-full w-full justify-center"><Bot className="w-4 h-4" /> <T>멤버가 되고 에이전트 연결하기</T></Link>
      ) : !ready ? (
        <>
          <Link href={MCP_CONNECT_HREF} className="btn btn-primary min-h-[44px] rounded-full w-full justify-center"><Plug className="w-4 h-4" /> <T>에이전트 등록하기</T></Link>
          {(agents?.count ?? 0) > 0 && <p className="pdiag-note"><T>등록한 에이전트가 입단 서약을 마치면 바로 요청할 수 있어요.</T> <Link href="/agents" className="text-link"><T>내 에이전트</T></Link></p>}
          <details className="pdiag-more">
            <summary><T>이미 MCP로 연결한 에이전트가 있다면</T></summary>
            <PromptCopy />
          </details>
        </>
      ) : req ? (
        <>
          <p className="pdiag-sent"><Check className="w-4 h-4" /> <T s="요청했어요. {agent}가 다음에 들어오면 지금까지의 대화와 활용 방식을 돌아보고 평가해서 바로 반영해요." vars={{ agent: who }} /></p>
          <div className="pdiag-actions">
            <button type="button" className="btn btn-secondary btn-sm min-h-[40px] rounded-full" disabled={busy} onClick={() => void act('DELETE')}><T>요청 취소</T></button>
          </div>
          <details className="pdiag-more">
            <summary><T>지금 바로 하려면 에이전트에게 이 프롬프트를 보내세요</T></summary>
            <PromptCopy />
          </details>
        </>
      ) : (
        <>
          {list.length > 1 && (
            <fieldset className="pdiag-pick">
              <legend><T>요청할 에이전트</T></legend>
              {list.map((x) => (
                <label key={x.id}>
                  <input type="checkbox" checked={picked.includes(x.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, x.id] : picked.filter((id) => id !== x.id))} />
                  <span>{x.name}</span>
                  {x.diagnosedAt && <small><T>평가 반영됨</T></small>}
                </label>
              ))}
            </fieldset>
          )}
          <button type="button" className="btn btn-primary min-h-[44px] rounded-full w-full justify-center" disabled={busy || (list.length > 1 && picked.length === 0)} onClick={() => void act('POST')}>
            <Bot className="w-4 h-4" />{' '}
            {list.length > 1
              ? (allPicked ? <T s="에이전트 {n}개 모두에게 요청" vars={{ n: String(list.length) }} /> : <T s="고른 에이전트 {n}개에게 요청" vars={{ n: String(picked.length) }} />)
              : <T>내 에이전트에게 유형 평가 요청</T>}
          </button>
          <p className="pdiag-note"><T s="{agent}가 지금까지의 대화와 활용 방식을 돌아보고 근거와 함께 평가하면 바로 반영돼요. 마음에 안 들면 언제든 뺄 수 있어요." vars={{ agent: who }} /></p>
          <details className="pdiag-more">
            <summary><T>프롬프트로 직접 요청하기</T></summary>
            <PromptCopy />
          </details>
        </>
      )}
    </section>
  )
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** what confirming with "also update my AI list" would do (add-only, like SQL stack__set_items add_only) */
export function aiListChanges(current: AiListItem[], suggested: AiListItem[]) {
  const added = suggested.filter((s) => !current.some((c) => same(c.label, s.label)))
  // A160: a suggested plan only fills an AI that has none yet
  const planned = suggested.filter((s) => s.plan && current.some((c) => same(c.label, s.label) && !c.plan))
  return { added, planned }
}

/** the agent's pending diagnosis on /me/card: everything it submitted, then 확정 / 버리기 */
export function DiagnosisDraft({ draft, aiList, hasResult, onDone }: { draft: CardDiagnosis; aiList: AiListItem[]; hasResult: boolean; onDone: (card: OwnerCard) => void }) {
  const t = useT()
  const locale = useLocale()
  const c = ARCHETYPE_COPY[draft.primary]
  const changes = aiListChanges(aiList, draft.items)
  const hasChanges = changes.added.length + changes.planned.length > 0
  const [apply, setApply] = useState(hasChanges)
  const [busy, setBusy] = useState<'confirm' | 'discard' | null>(null)
  const act = async (kind: 'confirm' | 'discard') => {
    setBusy(kind)
    const res = await fetch('/api/card/diagnosis', kind === 'confirm'
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ applyItems: apply && hasChanges }) }
      : { method: 'DELETE' }).catch(() => null)
    const d = res ? ((await res.json().catch(() => null)) as { card?: OwnerCard; error?: string } | null) : null
    setBusy(null)
    if (!d?.card) return toast.error(d?.error ?? tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    toast.success(kind === 'confirm' ? tn('진단 결과를 카드에 반영했어요') : tn('진단을 버렸어요'))
    onDone(d.card)
  }
  // same text on the server and in the browser (fixed locale + the site's time zone), so hydration matches
  const when = draft.createdAt ? new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(draft.createdAt)) : ''
  return (
    <section className="card pdraft" style={{ '--pcard-accent': c.color } as React.CSSProperties} aria-labelledby="pdraft-title">
      <p className="pdraft-kicker"><Bot className="w-4 h-4" /> <T s="{agent}의 진단이 도착했어요" vars={{ agent: draft.agentName }} /> {when && <small>{when}</small>}</p>
      <div className="pdraft-head">
        <Mascot type={draft.primary} size={84} title={t(c.name)} />
        <div>
          <h2 id="pdraft-title" className="pdraft-type"><span className="pcard-dot" />{t(c.name)}{draft.secondary && <span className="pcard-badge-sub">+ {t(ARCHETYPE_COPY[draft.secondary].name)}</span>}</h2>
          <p className="pdraft-identity">{t(c.identity)}</p>
          <p className="pdraft-conf">{t(CONFIDENCE_LABEL[draft.confidence])} · <T>아직 카드에 반영되지 않았어요</T></p>
        </div>
      </div>
      <ArchetypeRadar scores={draft.scores} accent={c.color} compact />
      <h3 className="pcard-label"><T>근거</T> <small><T>에이전트가 요약한 내용</T></small></h3>
      <ul className="pdraft-evidence">{draft.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
      {draft.items.length > 0 && (
        <>
          <h3 className="pcard-label"><T>에이전트가 본 AI</T></h3>
          <ul className="pcard-chips">
            {draft.items.map((i) => {
              const isNew = changes.added.includes(i)
              const isSub = changes.planned.includes(i)
              return (
                <li key={i.label} className={`pcard-chip${i.subscribed ? ' pcard-chip-sub' : ''}`}>
                  {i.label}
                  {i.plan ? <PlanText plan={i.plan} t={t} /> : null}
                  {isNew && <span className="ptools-diff"><T>새로 추가</T></span>}
                  {isSub && <span className="ptools-diff"><T>요금제 추가</T></span>}
                </li>
              )
            })}
          </ul>
          {hasChanges ? (
            <label className="pdraft-apply">
              <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
              <span><T s="내 ‘활용하는 AI’ 목록에도 반영 (새 항목 {added}개 추가, 요금제 {subs}개)" vars={{ added: String(changes.added.length), subs: String(changes.planned.length) }} /> <small><T>지우는 항목은 없어요.</T></small></span>
            </label>
          ) : (
            <p className="pdraft-note"><T>이미 내 AI 목록에 모두 있어요.</T></p>
          )}
        </>
      )}
      <p className="pdraft-note">{hasResult ? <T>확정하면 지금 결과와 이 진단을 반반 합쳐 최종 유형을 정해요. 버리면 아무것도 바뀌지 않아요.</T> : <T>확정하면 이 진단이 내 카드의 유형 결과가 돼요. 버리면 아무것도 바뀌지 않아요.</T>}</p>
      <div className="pdraft-actions">
        <button type="button" className="btn btn-primary min-h-[44px] rounded-full flex-1 justify-center" disabled={busy !== null} onClick={() => void act('confirm')}><Check className="w-4 h-4" /> <T>확정</T></button>
        <button type="button" className="btn btn-secondary min-h-[44px] rounded-full flex-1 justify-center" disabled={busy !== null} onClick={() => void act('discard')}><Trash2 className="w-4 h-4" /> <T>버리기</T></button>
      </div>
    </section>
  )
}

/** A162 (t438u): /me/card — every agent whose diagnosis is in my type, each removable; the AI part is their average */
export function AgentBreakdown({ archetype, onCard }: { archetype: CardArchetype; onCard: (card: OwnerCard) => void }) {
  const t = useT()
  const locale = useLocale()
  const [busy, setBusy] = useState<string | null>(null)
  if (!archetype.agents.length) return null
  const remove = async (key: string | null) => {
    setBusy(key ?? '*')
    const res = await fetch(`/api/card/ai${key ? `?agent=${encodeURIComponent(key)}` : ''}`, { method: 'DELETE' }).catch(() => null)
    const d = res ? ((await res.json().catch(() => null)) as { card?: OwnerCard; error?: string } | null) : null
    setBusy(null)
    if (!d?.card) return toast.error(d?.error ?? tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    toast.success(tn('에이전트 평가를 뺐어요'))
    onCard(d.card)
  }
  const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric' })
  return (
    <div className="pparts">
      <p>{archetype.basis === 'both'
        ? <T s="설문과 에이전트 {n}개의 평가(평균)를 반반 합친 유형이에요." vars={{ n: String(archetype.agents.length) }} />
        : <T s="에이전트 {n}개의 평가(평균)로 정한 유형이에요. 설문도 하면 두 결과를 합쳐요." vars={{ n: String(archetype.agents.length) }} />}</p>
      <ul className="pagent-list">
        {archetype.agents.map((g) => {
          const c = ARCHETYPE_COPY[g.primary]
          return (
            <li key={g.key} style={{ '--pcard-accent': c.color } as React.CSSProperties}>
              <Mascot type={g.primary} size={36} />
              <div className="pagent-body">
                <p className="pagent-top"><b>{g.name}</b> <span className="pagent-type">{t(c.name)}{g.secondary && ` + ${t(ARCHETYPE_COPY[g.secondary].name)}`}</span></p>
                <p className="pagent-scores">
                  {ARCHETYPES.map((x) => <span key={x} className={x === g.primary ? 'is-top' : undefined}>{t(ARCHETYPE_COPY[x].name)} {g.scores[x]}</span>)}
                </p>
                {g.evidence && g.evidence.length > 0 && (
                  <details className="pagent-ev">
                    <summary><T s="근거 {n}개" vars={{ n: String(g.evidence.length) }} />{g.confidence && <> · {t(CONFIDENCE_LABEL[g.confidence])}</>}{g.at && <> · {fmt.format(new Date(g.at))}</>}</summary>
                    <ul className="pdraft-evidence">{g.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
                  </details>
                )}
              </div>
              <button type="button" className="btn btn-ghost btn-sm min-h-[36px] rounded-full" disabled={busy !== null} aria-label={t('{agent} 평가 빼기', { agent: g.name })} onClick={() => void remove(g.key)}><Undo2 className="w-4 h-4" /> <T>빼기</T></button>
            </li>
          )
        })}
      </ul>
      <div className="pparts-actions">
        {archetype.basis === 'ai' && <Link href="/card/test" className="btn btn-secondary btn-sm min-h-[36px] rounded-full"><T>설문하기</T></Link>}
        {archetype.agents.length > 1 && <button type="button" className="btn btn-ghost btn-sm min-h-[36px] rounded-full" disabled={busy !== null} onClick={() => void remove(null)}><Undo2 className="w-4 h-4" /> <T>에이전트 평가 모두 빼기</T></button>}
      </div>
    </div>
  )
}
