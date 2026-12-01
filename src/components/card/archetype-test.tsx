'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { T } from '@/i18n/t'
import { tn, useT } from '@/i18n/client'
import { ARCHETYPE_COPY, ARCHETYPE_SOURCE, LOCAL_RESULT_KEY, PAIRING_LABEL, QUESTIONS, displayOrder, pairing, scoreAnswers, type Archetype, type TestResult } from '@/lib/archetypes'
import { TypeDetail } from './type-detail'

export type TestSharer = { key: string; name: string; primary: Archetype | null }

const parseAnswers = (raw: string | null): Archetype[] | null => {
  try {
    const r = JSON.parse(raw ?? 'null') as { answers?: unknown } | null
    return r && Array.isArray(r.answers) && scoreAnswers(r.answers) ? (r.answers as Archetype[]) : null
  } catch {
    return null
  }
}
const readRaw = () => {
  try {
    return localStorage.getItem(LOCAL_RESULT_KEY)
  } catch {
    return null
  }
}
const subscribe = (cb: () => void) => {
  window.addEventListener('storage', cb)
  return () => window.removeEventListener('storage', cb)
}

/** the visitor's own answers from an earlier run in this browser (null on the server and when there are none) */
export function useLocalAnswers(): Archetype[] | null {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null)
  return useMemo(() => parseAnswers(raw), [raw])
}

/**
 * A155: the ten-question archetype test. Members save to their card; signed-out visitors keep the
 * result in this browser and get the invite-only waitlist (credited to the card that sent them).
 */
export function ArchetypeTest({ signedIn, sharer }: { signedIn: boolean; sharer: TestSharer | null }) {
  const t = useT()
  const router = useRouter()
  const [step, setStep] = useState(-1)
  const [answers, setAnswers] = useState<Archetype[]>([])
  const [result, setResult] = useState<TestResult | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step, result])

  const pick = async (a: Archetype) => {
    const next = [...answers.slice(0, step), a]
    setAnswers(next)
    if (next.length < QUESTIONS.length) return setStep(step + 1)
    const r = scoreAnswers(next)
    if (!r) return
    if (signedIn) {
      setBusy(true)
      const res = await fetch('/api/card/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: next }) }).catch(() => null)
      setBusy(false)
      if (res?.ok) return router.push('/me/card?saved=1')
      // fall through: still show the result here
      toast.error(tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    } else {
      try {
        localStorage.setItem(LOCAL_RESULT_KEY, JSON.stringify({ answers: next, at: new Date().toISOString() }))
      } catch {
        /* private mode */
      }
    }
    setResult(r)
  }

  if (result) {
    const joinHref = `/join?from=card${sharer ? `&ref=${encodeURIComponent(sharer.key)}` : ''}&type=${result.primary}`
    const pair = sharer?.primary ? pairing(result.primary, sharer.primary) : null
    return (
      <div className="ptest-result">
        <p className="ptest-kicker"><T>내 유형은</T></p>
        <TypeDetail type={result.primary} secondary={result.secondary} scores={result.scores} />
        {sharer?.primary && pair && (
          <section className="ptype-block pvs">
            <h3 className="pcard-label"><T s="{name}님과 나" vars={{ name: sharer.name }} /> <span className="ptype-ours"><T>AI쓰발 해석</T></span></h3>
            <p className="pvs-line">{t(ARCHETYPE_COPY[result.primary].name)} × {t(ARCHETYPE_COPY[sharer.primary].name)}</p>
            <p className="pvs-label">{t(PAIRING_LABEL[pair])}</p>
          </section>
        )}
        {!signedIn && (
          <section className="ptest-cta">
            <h3 className="ptest-cta-title"><T>내 카드를 만들고 공유하려면</T></h3>
            <p className="ptest-cta-sub"><T>AI쓰발은 초대받은 사람만 들어올 수 있어요. 대기 명단에 올리면 자리가 날 때 초대 코드를 보내 드려요. 결과는 이 브라우저에 저장돼요.</T></p>
            <Link href={joinHref} className="btn btn-primary min-h-[44px] rounded-full w-full justify-center"><T>대기 명단에 올리기</T></Link>
            <Link href="/#login" className="text-link ptest-login"><T>초대장이 있거나 이미 회원이에요</T></Link>
          </section>
        )}
        <button type="button" className="text-link ptest-again" onClick={() => { setResult(null); setAnswers([]); setStep(-1) }}><T>테스트 다시 하기</T></button>
      </div>
    )
  }

  if (step < 0) {
    return (
      <div className="ptest-intro">
        {sharer && <p className="ptest-from"><T s="{name}님이 카드를 공유했어요" vars={{ name: sharer.name }} /></p>}
        <h1 className="ptest-title"><T>나는 제품 조직에서 어떤 사람일까?</T></h1>
        <p className="ptest-sub">
          <T>Claude Code를 만든 Boris Cherny는 좋은 제품 팀에 다섯 가지 원형이 있다고 말했어요. 프로토타이퍼, 빌더, 스위퍼, 그로워, 메인테이너. 열 가지 상황에 답하면 내가 어디에 가까운지 알려 드려요.</T>
        </p>
        <ul className="ptest-types">
          {(Object.keys(ARCHETYPE_COPY) as Archetype[]).map((a) => (
            <li key={a}><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[a].color }} />{t(ARCHETYPE_COPY[a].name)}</li>
          ))}
        </ul>
        <button type="button" className="btn btn-primary min-h-[44px] rounded-full w-full justify-center" onClick={() => setStep(0)}><T>테스트 시작 (약 2분)</T></button>
        <p className="ptest-note">
          <T>유형 이름과 정의는 Boris Cherny의 글에서 왔고, 질문·설명·궁합은 AI쓰발이 그 글을 바탕으로 만든 해석이에요.</T>{' '}
          <a className="text-link" href={ARCHETYPE_SOURCE.url} target="_blank" rel="noreferrer"><T>원문 보기</T></a>
        </p>
      </div>
    )
  }

  const q = QUESTIONS[step]
  const chosen = answers[step]
  return (
    <div className="ptest-q">
      <div className="ptest-top">
        <button type="button" className="ptest-back" onClick={() => setStep(step - 1)} aria-label={t('이전')}><ArrowLeft className="w-5 h-5" /></button>
        <div className="ptest-progress" role="progressbar" aria-valuemin={0} aria-valuemax={QUESTIONS.length} aria-valuenow={step + 1}>
          <span style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
        </div>
        <span className="ptest-count">{step + 1}/{QUESTIONS.length}</span>
      </div>
      <h2 className="ptest-question">{t(q.q)}</h2>
      <ul className="ptest-options">
        {displayOrder(step).map((a) => (
          <li key={a}>
            <button type="button" disabled={busy} className={`ptest-option${chosen === a ? ' is-chosen' : ''}`} onClick={() => void pick(a)}>{t(q.options[a])}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "my type vs yours" on a public card, from this browser's result or the signed-in viewer's card */
export function MyVsYours({ owner, ownerName, viewerType, cardKey }: { owner: Archetype; ownerName: string; viewerType: Archetype | null; cardKey: string }) {
  const t = useT()
  const local = useLocalAnswers()
  const mine = viewerType ?? (local ? (scoreAnswers(local)?.primary ?? null) : null)
  if (!mine) return null
  const pair = pairing(mine, owner)
  return (
    <section className="ptype-block pvs">
      <h3 className="pcard-label"><T s="{name}님과 나" vars={{ name: ownerName }} /> <span className="ptype-ours"><T>AI쓰발 해석</T></span></h3>
      <p className="pvs-line">{t(ARCHETYPE_COPY[mine].name)} × {t(ARCHETYPE_COPY[owner].name)}</p>
      <p className="pvs-label">{t(PAIRING_LABEL[pair])}</p>
      {!viewerType && <Link className="text-link" href={`/card/test?from=${encodeURIComponent(cardKey)}`}><T>다시 테스트하기</T></Link>}
    </section>
  )
}
