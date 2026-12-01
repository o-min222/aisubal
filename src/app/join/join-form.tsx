'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Lock } from 'lucide-react'
import { useLocalQuiz } from '@/components/card/archetype-test'
import { JOIN_ANSWER_MAX, JOIN_ANSWER_MIN, joinAnswerError, joinEmailError, type JoinQuestion } from '@/lib/join-rules'
import { T } from '@/i18n/t'
import { tx } from '@/i18n/client'

/** A152: the two questions every applicant answers (admins read them on /admin/waitlist). */
const QUESTIONS: { id: JoinQuestion; label: string; hint: string; placeholder: string }[] = [
  { id: 'expectation', label: 'AI쓰발에서 기대하는 것', hint: '어떤 사람들과 무엇을 나누고 싶은지', placeholder: '예: 다른 분들이 AI 에이전트를 실제 업무에 어떻게 쓰는지 보고 배우고 싶어요' },
  { id: 'aiExperience', label: 'AI를 어떻게 써오셨나요', hint: '쓰는 도구와 해 본 일', placeholder: '예: Claude Code로 사이드 프로젝트를 만들고, ChatGPT로 리서치를 정리해요' },
]

/** A57: the sign-up form and the live '현재 대기자 N명' line (refreshed every 30s). */
export function JoinForm({ initialWaiting, source, referral = null }: { initialWaiting: number | null; source: string | null; referral?: { ref: string | null; channel: string | null } | null }) {
  // A156: a survey taken signed-out in this browser goes with the sign-up (letters only; the server scores it)
  const quiz = useLocalQuiz()
  const [email, setEmail] = useState('')
  const [answers, setAnswers] = useState<Record<JoinQuestion, string>>({ expectation: '', aiExperience: '' })
  const [badField, setBadField] = useState<JoinQuestion | 'email' | null>(null)
  const refs = { expectation: useRef<HTMLTextAreaElement>(null), aiExperience: useRef<HTMLTextAreaElement>(null) }
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [waiting, setWaiting] = useState(initialWaiting)

  useEffect(() => {
    const tick = async () => {
      if (document.hidden) return
      const d = await fetch('/api/join', { cache: 'no-store' }).then((r) => r.json()).catch(() => null)
      if (typeof d?.waiting === 'number') setWaiting(d.waiting)
    }
    const id = window.setInterval(tick, 30_000)
    return () => window.clearInterval(id)
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const bad = joinEmailError(email)
    if (bad) {
      setBadField('email')
      return setError(tx(bad))
    }
    for (const q of QUESTIONS) {
      const m = joinAnswerError(q.id, answers[q.id])
      if (m) {
        setBadField(q.id)
        refs[q.id].current?.focus()
        return setError(`${tx(q.label)}: ${tx(m)}`)
      }
    }
    setBusy(true)
    setError(null)
    setBadField(null)
    try {
      const res = await fetch('/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, expectation: answers.expectation.trim(), aiExperience: answers.aiExperience.trim(), source, website, ref: referral?.ref ?? quiz?.from ?? null, channel: referral?.channel ?? quiz?.ch ?? null, quiz: quiz ? { letters: quiz.letters, items: quiz.items } : null }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (d.field === 'expectation' || d.field === 'aiExperience') setBadField(d.field)
        throw new Error(d.error || tx('처리에 실패했어요.'))
      }
      if (typeof d.waiting === 'number') setWaiting(d.waiting)
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('처리에 실패했어요.'))
    } finally {
      setBusy(false)
    }
  }

  const count = waiting !== null && waiting > 0 ? (
    <p className="join-count" aria-live="polite"><span className="join-dot" aria-hidden /> {tx('현재 대기자 {n}명', { n: waiting.toLocaleString('en-US') })}</p>
  ) : null

  if (done) {
    return (
      <div className="join-done" role="status">
        <CheckCircle2 className="w-6 h-6" />
        <p className="join-done-title"><T>대기 명단에 올렸어요</T></p>
        <p className="join-sub"><T>초대 코드가 생기면 이 이메일로 알려 드릴게요. 같은 이메일로 다시 신청할 필요는 없어요.</T></p>
        {count}
      </div>
    )
  }

  return (
    <form className="join-form" onSubmit={submit} noValidate>
      {quiz && <p className="join-archetype"><Lock className="w-4 h-4" /> <T>유형 테스트 답변도 함께 저장돼요. 이 이메일로 가입하면 결과와 카드가 바로 만들어져요.</T></p>}
      {count}
      <label className="join-label" htmlFor="join-email"><T>이메일</T></label>
      <input id="join-email" type="email" inputMode="email" autoComplete="email" className="input w-full" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" maxLength={254} required aria-invalid={badField === 'email' || undefined} />
      {QUESTIONS.map((q) => {
        const n = answers[q.id].trim().length
        return (
          <div key={q.id} className="join-q">
            <label className="join-label" htmlFor={`join-${q.id}`}><T>{q.label}</T></label>
            <p className="join-hint" id={`join-${q.id}-hint`}><T>{q.hint}</T> · {tx('{min}–{max}자', { min: JOIN_ANSWER_MIN, max: JOIN_ANSWER_MAX })}</p>
            <textarea
              id={`join-${q.id}`}
              ref={refs[q.id]}
              className="input w-full join-answer"
              rows={3}
              value={answers[q.id]}
              onChange={(e) => {
                const v = e.target.value
                setAnswers((a) => ({ ...a, [q.id]: v }))
                if (badField === q.id) {
                  setBadField(null)
                  setError(null)
                }
              }}
              maxLength={JOIN_ANSWER_MAX}
              placeholder={tx(q.placeholder)}
              required
              aria-required="true"
              aria-invalid={badField === q.id || undefined}
              aria-describedby={`join-${q.id}-hint join-${q.id}-n`}
            />
            <p className={`join-n${n > 0 && n < JOIN_ANSWER_MIN ? ' is-short' : ''}`} id={`join-${q.id}-n`} aria-live="off">{n}/{JOIN_ANSWER_MAX}</p>
          </div>
        )
      })}
      <input type="text" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} className="join-hp" tabIndex={-1} autoComplete="off" aria-hidden />
      {error && <p className="join-error" role="alert">{error}</p>}
      <button type="submit" disabled={busy || !email.trim()} className="btn btn-primary teaser-cta-btn">{busy ? <T>보내는 중…</T> : <T>대기 명단에 이름 올리기</T>}</button>
      <p className="join-fine"><T>이메일은 초대 연락에만 써요.</T></p>
    </form>
  )
}
