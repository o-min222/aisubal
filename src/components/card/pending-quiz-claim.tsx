'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { tn } from '@/i18n/client'
import { clearLocalQuiz, useLocalQuiz } from './archetype-test'

/**
 * A156: the survey someone took before joining (kept in this browser) becomes their result the first time they
 * are inside as a member: an empty card only, tools added to their AI list, then the browser copy is cleared.
 * Mounted in the signed-in shell; does nothing (no request) when this browser has no saved answers.
 */
export function PendingQuizClaim() {
  const quiz = useLocalQuiz()
  const router = useRouter()
  const sent = useRef(false)
  useEffect(() => {
    if (!quiz || sent.current) return
    sent.current = true
    void (async () => {
      const res = await fetch('/api/card/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ letters: quiz.letters, items: quiz.items, mode: 'claim' }) }).catch(() => null)
      if (!res || res.status >= 500) return // try again on a later page
      const d = (await res.json().catch(() => null)) as { claimed?: boolean } | null
      clearLocalQuiz()
      if (d?.claimed) {
        toast.success(tn('가입 전에 한 유형 테스트 결과가 준비됐어요'), { action: { label: tn('내 카드 보기'), onClick: () => router.push('/me/card?saved=1') } })
        router.refresh()
      }
    })()
  }, [quiz, router])
  return null
}
