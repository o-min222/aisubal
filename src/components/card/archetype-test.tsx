'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Lock, Plus, RotateCcw, X } from 'lucide-react'
import { toast } from 'sonner'
import { T } from '@/i18n/t'
import { tn, useT } from '@/i18n/client'
import { ARCHETYPES, ARCHETYPE_COPY, ARCHETYPE_SOURCE, LOCAL_QUIZ_KEY, PAIRING_LABEL, pairing, type Archetype, type CardChannel } from '@/lib/archetypes'
import { AI_SUGGESTIONS, AI_LIMIT } from '@/lib/profile-stack'
import { PAID, normalizePlanItem } from '@/lib/ai-plans'
import { PlanPicker } from '@/components/profile/plan-picker'
import { Mascot } from './mascot'
import { AgentDiagnose } from './agent-diagnose'
import type { CardAgents, DiagnosisRequest } from '@/lib/data/cards'
import { toolItems, type ToolItem } from '@/lib/card-tools'

/** what the browser gets from the server: question text and letter options, never the type behind a letter */
export type QuizQuestion = { id: string; q: string; options: { id: string; text: string }[] }
export type TestSharer = { key: string; name: string }
/** a signed-out visitor's answers, kept in this browser until they join (no type in it) */
export type LocalQuiz = { letters: string[]; items: ToolItem[] | null; from: string | null; ch: CardChannel | null; at: string }

/** paid plans offered as quick picks in the tools step (the profile editor has the full list) */
const norm = (s: string) => s.trim().toLowerCase()

const readRaw = () => {
  try {
    return localStorage.getItem(LOCAL_QUIZ_KEY)
  } catch {
    return null
  }
}
const subscribeStorage = (cb: () => void) => {
  window.addEventListener('storage', cb)
  return () => window.removeEventListener('storage', cb)
}
export function parseLocalQuiz(raw: string | null): LocalQuiz | null {
  try {
    const r = JSON.parse(raw ?? 'null') as Partial<LocalQuiz> | null
    if (!r || !Array.isArray(r.letters) || r.letters.length !== 10 || !r.letters.every((l) => typeof l === 'string' && /^[a-e]$/.test(l))) return null
    const items = Array.isArray(r.items) ? r.items.filter((i): i is ToolItem => !!i && typeof i.label === 'string' && i.label.trim().length > 0).slice(0, AI_LIMIT) : null
    return { letters: r.letters, items, from: typeof r.from === 'string' ? r.from : null, ch: (r.ch as CardChannel) ?? null, at: String(r.at ?? '') }
  } catch {
    return null
  }
}
/** the survey this browser kept from before joining (null on the server) */
export function useLocalQuiz(): LocalQuiz | null {
  const raw = useSyncExternalStore(subscribeStorage, readRaw, () => null)
  return useMemo(() => parseLocalQuiz(raw), [raw])
}
export function clearLocalQuiz() {
  try {
    localStorage.removeItem(LOCAL_QUIZ_KEY)
    window.dispatchEvent(new StorageEvent('storage'))
  } catch {
    /* ignore */
  }
}

/**
 * A155/A156: ten situations + which AI they use. Anyone can take it; only members see a result. Browsers send
 * letters only and the server computes the type (members: saved to their card, tools to their profile AI list).
 * Signed-out visitors get the members-only gate; their answers wait in this browser (and on the waitlist row).
 */
export function ArchetypeTest({ questions, signedIn, sharer, channel, prefill, agents = null, request = null }: { questions: QuizQuestion[]; signedIn: boolean; sharer: TestSharer | null; channel: CardChannel | null; prefill: ToolItem[] | null; agents?: CardAgents | null; request?: DiagnosisRequest | null }) {
  const t = useT()
  const router = useRouter()
  const stored = useLocalQuiz()
  const total = questions.length
  const [step, setStep] = useState(-1) // -1 intro · 0..total-1 questions · total = tools · total+1 = gate
  const [letters, setLetters] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step])

  const finish = async (items: ToolItem[] | null) => {
    if (signedIn) {
      setBusy(true)
      const res = await fetch('/api/card/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ letters, items }) }).catch(() => null)
      setBusy(false)
      if (res?.ok) return router.push('/me/card?saved=1')
      return void toast.error(tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    }
    try {
      const q: LocalQuiz = { letters, items, from: sharer?.key ?? null, ch: channel, at: new Date().toISOString() }
      localStorage.setItem(LOCAL_QUIZ_KEY, JSON.stringify(q))
    } catch {
      /* private mode: the gate still works, the answers just won't carry over */
    }
    setStep(total + 1)
  }

  if (step === total + 1) {
    return <ResultGate sharer={sharer} channel={channel} onRetake={() => { clearLocalQuiz(); setLetters([]); setStep(-1) }} />
  }

  if (step === total) {
    return <ToolsStep signedIn={signedIn} prefill={prefill} busy={busy} onBack={() => setStep(total - 1)} onDone={(items) => void finish(items)} />
  }

  if (step < 0) {
    return (
      <div className="ptest-intro">
        {sharer && <p className="ptest-from"><T s="{name}님이 카드를 공유했어요" vars={{ name: sharer.name }} /></p>}
        <div className="ptest-mascots" aria-hidden>{ARCHETYPES.map((a) => <Mascot key={a} type={a} size={56} />)}</div>
        <h1 className="ptest-title"><T>나는 제품 조직에서 어떤 사람일까?</T></h1>
        <p className="ptest-sub">
          <T>Claude Code를 만든 Boris Cherny는 좋은 제품 팀에 다섯 가지 원형이 있다고 말했어요. 프로토타이퍼, 빌더, 스위퍼, 그로워, 메인테이너. 열 가지 상황과 쓰는 AI를 답하면 내가 어디에 가까운지 알려 드려요.</T>
        </p>
        <ul className="ptest-types">
          {ARCHETYPES.map((a) => (
            <li key={a}><span className="pcard-match-dot" style={{ background: ARCHETYPE_COPY[a].color }} />{t(ARCHETYPE_COPY[a].name)}</li>
          ))}
        </ul>
        {!signedIn && stored && (
          <p className="ptest-stored"><Lock className="w-4 h-4" /> <T>이 브라우저에 답변이 저장돼 있어요. 멤버가 되면 바로 결과를 볼 수 있어요.</T> <button type="button" className="text-link" onClick={() => setStep(total + 1)}><T>멤버 되기</T></button></p>
        )}
        <button type="button" className="btn btn-primary min-h-[44px] rounded-full w-full justify-center" onClick={() => setStep(0)}><T>테스트 시작 (약 3분)</T></button>
        {!signedIn && <p className="ptest-note"><Lock className="w-3.5 h-3.5 inline -mt-0.5" /> <T>누구나 답할 수 있지만, 결과는 AI쓰발 멤버만 볼 수 있어요.</T></p>}
        <p className="ptest-or"><span><T>선택 사항</T></span></p>
        <AgentDiagnose signedIn={signedIn} joinHref={joinHref(sharer, channel)} agents={agents} request={request} />
        <p className="ptest-note">
          <T>유형 이름과 정의는 Boris Cherny의 글에서 왔고, 질문·설명·궁합은 AI쓰발이 그 글을 바탕으로 만든 해석이에요.</T>{' '}
          <a className="text-link" href={ARCHETYPE_SOURCE.url} target="_blank" rel="noreferrer"><T>원문 보기</T></a>
        </p>
      </div>
    )
  }

  const q = questions[step]
  const chosen = letters[step]
  const pick = (id: string) => {
    setLetters([...letters.slice(0, step), id])
    setStep(step + 1)
  }
  return (
    <div className="ptest-q">
      <Progress step={step} total={total + 1} onBack={() => setStep(step - 1)} />
      <h2 className="ptest-question">{q.q}</h2>
      <ul className="ptest-options">
        {q.options.map((o) => (
          <li key={o.id}>
            <button type="button" className={`ptest-option${chosen === o.id ? ' is-chosen' : ''}`} onClick={() => pick(o.id)}>{o.text}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Progress({ step, total, onBack }: { step: number; total: number; onBack: () => void }) {
  const t = useT()
  return (
    <div className="ptest-top">
      <button type="button" className="ptest-back" onClick={onBack} aria-label={t('이전')}><ArrowLeft className="w-5 h-5" /></button>
      <div className="ptest-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={step + 1}>
        <span style={{ width: `${((step + 1) / total) * 100}%` }} />
      </div>
      <span className="ptest-count">{step + 1}/{total}</span>
    </div>
  )
}

/** the interview's last step: which AI they use and pay for (chips + free text). Members start from their profile list. */
/** prefill → one row per AI with its plan (same rules as the server: plan-as-label splits, duplicates merge) */
function planList(prefill: ToolItem[] | null): ToolItem[] {
  const r = toolItems(prefill)
  return Array.isArray(r) ? r.map((i) => ({ ...i, plan: i.plan !== undefined ? i.plan : i.subscribed ? PAID : null })) : []
}

function ToolsStep({ signedIn, prefill, busy, onBack, onDone }: { signedIn: boolean; prefill: ToolItem[] | null; busy: boolean; onBack: () => void; onDone: (items: ToolItem[] | null) => void }) {
  const t = useT()
  // A160: the profile list (or saved answers) may still hold 'ChatGPT Pro' as its own AI: show it as ChatGPT · Pro
  const start = useMemo(() => planList(prefill), [prefill])
  const [items, setItems] = useState<ToolItem[]>(start)
  const [text, setText] = useState('')
  const has = (label: string) => items.some((i) => norm(i.label) === norm(label))
  const toggle = (label: string) => {
    if (has(label)) return setItems(items.filter((i) => norm(i.label) !== norm(label)))
    if (items.length >= AI_LIMIT) return void toast.error(tn('{n}개까지 추가할 수 있어요.', { n: AI_LIMIT }))
    setItems([...items, { label, subscribed: false, plan: null }])
  }
  const add = () => {
    const raw = text.replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!raw) return
    // A160: 'Claude Max' typed → Claude with the Max plan
    const n = normalizePlanItem({ label: raw })
    if (has(n.label)) setItems(items.map((i) => (norm(i.label) === norm(n.label) && !i.plan ? { ...i, plan: n.plan, subscribed: n.subscribed } : i)))
    else if (items.length >= AI_LIMIT) toast.error(tn('{n}개까지 추가할 수 있어요.', { n: AI_LIMIT }))
    else setItems([...items, n])
    setText('')
  }
  const setPlan = (i: ToolItem, plan: string | null) => setItems(items.map((x) => (x === i ? { ...x, plan, subscribed: plan !== null && plan !== 'free' } : x)))
  const before = useMemo(() => new Map(start.map((i) => [norm(i.label), i])), [start])
  const removed = start.filter((p) => !has(p.label))
  const extraPicks = items.filter((i) => !AI_SUGGESTIONS.includes(i.label))

  return (
    <div className="ptest-q ptools">
      <Progress step={10} total={11} onBack={onBack} />
      <h2 className="ptest-question"><T>요즘 어떤 AI를 쓰고 있나요?</T></h2>
      <p className="ptools-sub"><T>쓰는 걸 모두 고르고, 원하면 쓰는 요금제도 골라 주세요. 목록에 없으면 직접 입력해요.</T></p>

      <h3 className="pcard-label"><T>AI 도구</T></h3>
      <ul className="ptools-chips">
        {AI_SUGGESTIONS.map((label) => (
          <li key={label}><button type="button" aria-pressed={has(label)} className={`ptools-chip${has(label) ? ' is-on' : ''}`} onClick={() => toggle(label)}>{label}</button></li>
        ))}
        {extraPicks.map((i) => (
          <li key={i.label}><button type="button" aria-pressed className="ptools-chip is-on" onClick={() => toggle(i.label)}>{i.label}</button></li>
        ))}
      </ul>
      <form className="ptools-add" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder={t('직접 입력 (예: Gemini, Notion AI)')} aria-label={t('AI 직접 입력')} />
        <button type="submit" className="btn btn-secondary btn-sm min-h-[40px] rounded-full" disabled={!text.trim()}><Plus className="w-4 h-4" /> <T>추가</T></button>
      </form>

      {items.length > 0 && (
        <>
          <h3 className="pcard-label"><T s="고른 AI {n}개" vars={{ n: String(items.length) }} /></h3>
          <ul className="ptools-list">
            {items.map((i) => {
              const prev = before.get(norm(i.label))
              const badge = signedIn && prefill ? (!prev ? t('새로 추가') : (prev.plan ?? null) !== (i.plan ?? null) ? t('요금제 바뀜') : null) : null
              return (
                <li key={i.label}>
                  <span className="ptools-name">{i.label}{badge && <span className="ptools-diff">{badge}</span>}</span>
                  <PlanPicker label={i.label} plan={i.plan} onChange={(plan) => setPlan(i, plan)} />
                  <button type="button" className="ptools-x" aria-label={t('{label} 빼기', { label: i.label })} onClick={() => setItems(items.filter((x) => x !== i))}><X className="w-4 h-4" /></button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {signedIn && removed.length > 0 && (
        <p className="ptools-removed">
          <T s="프로필 목록에서 빠지는 것: {list}" vars={{ list: removed.map((r) => r.label).join(', ') }} />{' '}
          <button type="button" className="text-link" onClick={() => setItems([...items, ...removed])}><RotateCcw className="w-3.5 h-3.5 inline -mt-0.5" /> <T>되돌리기</T></button>
        </p>
      )}
      <p className="ptools-note">{signedIn ? <T>확인하면 내 프로필의 ‘활용하는 AI’ 목록에 그대로 저장돼요. 프로필에서 언제든 고칠 수 있어요.</T> : <T>답변은 이 브라우저에만 저장되고, 멤버가 되면 프로필의 ‘활용하는 AI’ 목록이 돼요.</T>}</p>
      <button type="button" disabled={busy} className="btn btn-primary min-h-[44px] rounded-full w-full justify-center" onClick={() => onDone(items)}>
        {signedIn ? <T>확인하고 결과 보기</T> : <T>답변 저장하기</T>}
      </button>
      <button type="button" disabled={busy} className="text-link ptest-again" onClick={() => onDone(null)}>{signedIn ? <T>AI 목록은 그대로 두고 결과 보기</T> : <T>AI는 건너뛰기</T>}</button>
    </div>
  )
}

/** signed-out visitors after the survey: no result, no type anywhere — join first */
/** the waitlist link, credited to whoever shared the card (and the channel it came through) */
function joinHref(sharer: TestSharer | null, channel: CardChannel | null) {
  const qs = new URLSearchParams({ from: 'card' })
  if (sharer) qs.set('ref', sharer.key)
  if (sharer && channel) qs.set('ch', channel)
  return `/join?${qs.toString()}`
}

export function ResultGate({ sharer, channel, onRetake }: { sharer: TestSharer | null; channel: CardChannel | null; onRetake?: () => void }) {
  return (
    <div className="ptest-gate">
      <div className="ptest-mascots ptest-mascots-gate" aria-hidden>{ARCHETYPES.map((a) => <Mascot key={a} type={a} size={64} />)}</div>
      <p className="ptest-gate-lock"><Lock className="w-4 h-4" /> <T>답변을 저장했어요</T></p>
      <h1 className="ptest-title"><T>결과는 AI쓰발 멤버만 볼 수 있어요</T></h1>
      <p className="ptest-sub"><T>다섯 캐릭터 중 누가 나일까요? 멤버가 되면 저장한 답변으로 내 유형, 캐릭터, 성향 차트가 담긴 카드가 바로 만들어져요.</T></p>
      <Link href={joinHref(sharer, channel)} className="btn btn-primary min-h-[44px] rounded-full w-full justify-center"><T>대기 명단에 올리기</T></Link>
      <Link href="/?next=%2Fme%2Fcard" className="btn btn-secondary min-h-[44px] rounded-full w-full justify-center"><T>초대 코드가 있어요</T></Link>
      <p className="ptest-note"><T>AI쓰발은 초대받은 사람만 들어올 수 있어요. 대기 명단에 올리면 자리가 날 때 초대 코드를 보내 드려요. 이미 멤버라면 로그인하면 돼요.</T> <Link href="/?next=%2Fme%2Fcard" className="text-link"><T>로그인</T></Link></p>
      {onRetake && <button type="button" className="text-link ptest-again" onClick={onRetake}><T>처음부터 다시 답하기</T></button>}
    </div>
  )
}

/** "my type vs yours" on a public card — members only (a signed-out visitor has no result to compare) */
export function MyVsYours({ owner, ownerName, viewerType }: { owner: Archetype; ownerName: string; viewerType: Archetype }) {
  const t = useT()
  const pair = pairing(viewerType, owner)
  return (
    <section className="ptype-block pvs">
      <h3 className="pcard-label"><T s="{name}님과 나" vars={{ name: ownerName }} /> <span className="ptype-ours"><T>AI쓰발 해석</T></span></h3>
      <p className="pvs-line">{t(ARCHETYPE_COPY[viewerType].name)} × {t(ARCHETYPE_COPY[owner].name)}</p>
      <p className="pvs-label">{t(PAIRING_LABEL[pair])}</p>
    </section>
  )
}
