'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Bot, Check, Copy, Lock, Plug, Trash2 } from 'lucide-react'
import { T } from '@/i18n/t'
import { tn, useLocale, useT } from '@/i18n/client'
import { ARCHETYPE_COPY } from '@/lib/archetypes'
import { CONFIDENCE_LABEL, DIAGNOSE_PROMPT, MCP_CONNECT_HREF, type CardDiagnosis } from '@/lib/card-diagnosis'
import type { AiListItem } from '@/lib/data/profile-stack'
import type { OwnerCard } from '@/lib/data/cards'
import { ArchetypeRadar } from './archetype-radar'
import { Mascot } from './mascot'

/**
 * A157: the second way to a result: "diagnose me with my own agent". Members copy a prompt into an agent they
 * connected over MCP; signed-out visitors see the option too, but agent tokens are member-only, so it leads to joining.
 */
export function AgentDiagnose({ signedIn, joinHref, compact = false }: { signedIn: boolean; joinHref?: string; compact?: boolean }) {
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
    <section className={`pdiag${compact ? ' pdiag-compact' : ''}`} aria-labelledby="pdiag-title">
      <h2 id="pdiag-title" className="pdiag-title"><Bot className="w-4 h-4" /> <T>내 에이전트로 진단하기</T></h2>
      <p className="pdiag-sub"><T>설문 대신, MCP로 연결한 내 에이전트(Claude, ChatGPT, Cursor, Grok Bot 등)가 함께 일한 기억을 바탕으로 내 유형을 진단해요. 결과는 내가 확인하고 확정해야 카드에 반영돼요.</T></p>
      {signedIn ? (
        <>
          <div className="pdiag-prompt">
            <p>{prompt}</p>
            <button type="button" className="btn btn-secondary btn-sm min-h-[36px] rounded-full" onClick={() => void copy()}>
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? <T>복사됨</T> : <T>프롬프트 복사</T>}
            </button>
          </div>
          <p className="pdiag-note">
            <Plug className="w-3.5 h-3.5 inline -mt-0.5" /> <T>아직 에이전트를 연결하지 않았다면</T> <Link href={MCP_CONNECT_HREF} className="text-link"><T>MCP 연결 안내</T></Link>
          </p>
        </>
      ) : (
        <>
          <p className="pdiag-note"><Lock className="w-3.5 h-3.5 inline -mt-0.5" /> <T>에이전트 연결은 멤버만 할 수 있어서, 에이전트 진단도 멤버가 된 뒤에 쓸 수 있어요.</T></p>
          <Link href={joinHref ?? '/join?from=card'} className="btn btn-secondary min-h-[44px] rounded-full w-full justify-center"><T>멤버가 되고 에이전트로 진단하기</T></Link>
        </>
      )}
    </section>
  )
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** what confirming with "also update my AI list" would do (add-only, like SQL stack__set_items add_only) */
export function aiListChanges(current: AiListItem[], suggested: AiListItem[]) {
  const added = suggested.filter((s) => !current.some((c) => same(c.label, s.label)))
  const subscribed = suggested.filter((s) => s.subscribed && current.some((c) => same(c.label, s.label) && !c.subscribed))
  return { added, subscribed }
}

/** the agent's pending diagnosis on /me/card: everything it submitted, then 확정 / 버리기 */
export function DiagnosisDraft({ draft, aiList, hasResult, onDone }: { draft: CardDiagnosis; aiList: AiListItem[]; hasResult: boolean; onDone: (card: OwnerCard) => void }) {
  const t = useT()
  const locale = useLocale()
  const c = ARCHETYPE_COPY[draft.primary]
  const changes = aiListChanges(aiList, draft.items)
  const hasChanges = changes.added.length + changes.subscribed.length > 0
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
              const isSub = changes.subscribed.includes(i)
              return (
                <li key={i.label} className={`pcard-chip${i.subscribed ? ' pcard-chip-sub' : ''}`}>
                  {i.label}
                  <span className="pcard-chip-kind">{i.subscribed ? t('구독 중') : t('사용 중')}</span>
                  {isNew && <span className="ptools-diff"><T>새로 추가</T></span>}
                  {isSub && <span className="ptools-diff"><T>구독 표시 바뀜</T></span>}
                </li>
              )
            })}
          </ul>
          {hasChanges ? (
            <label className="pdraft-apply">
              <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
              <span><T s="내 ‘활용하는 AI’ 목록에도 반영 (새 항목 {added}개 추가, 구독 표시 {subs}개)" vars={{ added: String(changes.added.length), subs: String(changes.subscribed.length) }} /> <small><T>지우는 항목은 없어요.</T></small></span>
            </label>
          ) : (
            <p className="pdraft-note"><T>이미 내 AI 목록에 모두 있어요.</T></p>
          )}
        </>
      )}
      <p className="pdraft-note">{hasResult ? <T>확정하면 지금 카드의 유형 결과가 이 진단으로 바뀌어요. 버리면 아무것도 바뀌지 않아요.</T> : <T>확정하면 이 진단이 내 카드의 유형 결과가 돼요. 버리면 아무것도 바뀌지 않아요.</T>}</p>
      <div className="pdraft-actions">
        <button type="button" className="btn btn-primary min-h-[44px] rounded-full flex-1 justify-center" disabled={busy !== null} onClick={() => void act('confirm')}><Check className="w-4 h-4" /> <T>확정</T></button>
        <button type="button" className="btn btn-secondary min-h-[44px] rounded-full flex-1 justify-center" disabled={busy !== null} onClick={() => void act('discard')}><Trash2 className="w-4 h-4" /> <T>버리기</T></button>
      </div>
    </section>
  )
}

/** where the card's result came from, shown under the type (the evidence list only when the caller passes it) */
export function ResultSource({ source, agentName, evidence }: { source: string; agentName: string | null; evidence?: string[] | null }) {
  const diag = source === 'diagnosis'
  return (
    <div className="psource">
      <p className="psource-line">{diag ? <><Bot className="w-3.5 h-3.5" /> <T s="에이전트 진단 · {agent}" vars={{ agent: agentName ?? 'Agent' }} /></> : <T>설문 결과</T>}</p>
      {diag && evidence && evidence.length > 0 && <ul className="psource-evidence">{evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  )
}
