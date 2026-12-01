'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { X } from 'lucide-react'
import { ARCHETYPES } from '@/lib/archetypes'
import { tn } from '@/i18n/client'
import { T } from '@/i18n/t'
import { Mascot } from './mascot'
import { useLocalQuiz } from './archetype-test'
import {
  OPEN_MODAL_SELECTOR,
  TEST_PROMO_SESSION_KEY,
  TEST_PROMO_SNOOZE_KEY,
  shouldShowTestPromo,
  snoozeExpiry,
  type PromoAudience,
} from '@/lib/test-promo'

const read = (k: string, s: Storage | undefined) => { try { return s?.getItem(k) ?? null } catch { return null } }
const write = (k: string, v: string, s: Storage | undefined) => { try { s?.setItem(k, v) } catch { /* private mode */ } }
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * t444u: '나는 어떤 빌더일까?' — the AI 유형 검사 invitation shown on entering AI쓰발 (members without a type on /feed,
 * signed-out visitors on the plain landing). Bottom sheet on phones, small centred modal on wider screens;
 * 일주일간 보지 않기 snoozes it 7 days (this browser, and for members on the server), 닫기 only for this session.
 */
export function TestPromo({ audience, hasResult = false, snoozedUntil = null }: { audience: PromoAudience; hasResult?: boolean; snoozedUntil?: string | null }) {
  const pathname = usePathname()
  const quiz = useLocalQuiz()
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    if (open) return
    const check = () => shouldShowTestPromo({
      audience,
      pathname,
      search: window.location.search,
      hasResult,
      hasLocalQuiz: Boolean(quiz),
      shownThisSession: read(TEST_PROMO_SESSION_KEY, window.sessionStorage) === '1',
      snoozedUntil: [snoozedUntil, Number(read(TEST_PROMO_SNOOZE_KEY, window.localStorage)) || null],
      now: Date.now(),
      modalOpen: Boolean(document.querySelector(OPEN_MODAL_SELECTOR)),
    })
    // let the page settle first (and step aside if another sheet opened meanwhile)
    const t = window.setTimeout(() => {
      if (!check()) return
      write(TEST_PROMO_SESSION_KEY, '1', window.sessionStorage)
      back.current = document.activeElement as HTMLElement | null
      setOpen(true)
    }, 900)
    return () => window.clearTimeout(t)
  }, [audience, pathname, hasResult, snoozedUntil, quiz, open])

  const close = useCallback(() => {
    setOpen(false)
    back.current?.focus?.()
  }, [])

  const snooze = useCallback(() => {
    write(TEST_PROMO_SNOOZE_KEY, String(snoozeExpiry(Date.now())), window.localStorage)
    if (audience === 'member') void fetch('/api/card/promo', { method: 'POST' }).catch(() => null)
    close()
  }, [audience, close])

  useEffect(() => {
    if (!open) return
    const html = document.documentElement
    const prev = html.style.overflow
    html.style.overflow = 'hidden'
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return }
      if (e.key !== 'Tab' || !panel.current) return
      const els = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!els.length) return
      const first = els[0], last = els[els.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      else if (!panel.current.contains(document.activeElement)) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); html.style.overflow = prev }
  }, [open, close])

  if (!open) return null
  return (
    <div className="tpromo-backdrop" onClick={close}>
      <div
        ref={panel}
        className="tpromo"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-state="open"
        tabIndex={-1}
        data-test-promo
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="tpromo-x" onClick={close} aria-label={tn('닫기')}><X className="w-4 h-4" aria-hidden /></button>
        <div className="tpromo-cats" aria-hidden>
          {ARCHETYPES.map((a) => <Mascot key={a} type={a} size={56} />)}
        </div>
        <h2 id={titleId} className="tpromo-title"><T>나는 어떤 빌더일까?</T></h2>
        <p className="tpromo-sub"><T>10문항, 3분이면 내 AI 유형이 나와요. 에이전트 진단은 원할 때만 더하면 돼요.</T></p>
        <Link href="/card/test" className="tpromo-go" data-promo-primary onClick={() => setOpen(false)}><T>검사하기</T></Link>
        <div className="tpromo-foot">
          <button type="button" onClick={snooze}><T>일주일간 보지 않기</T></button>
          <button type="button" onClick={close}><T>닫기</T></button>
        </div>
      </div>
    </div>
  )
}
