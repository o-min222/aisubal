'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useLocale, useT } from '@/i18n/client'
import { dailyQuote } from '@/lib/daily-quote'

/**
 * t447u: 오늘의 한마디 under the logo while the app opens. It belongs to the opening only: once the member moves to
 * another page in this tab, loading screens and /feed stop showing it (a full reload counts as opening again).
 */
let movedOn = false

/** Mounted once in the member shell: notes the first in-app page change. */
export function OpeningTracker() {
  const pathname = usePathname()
  const first = useRef(pathname)
  useEffect(() => {
    if (pathname !== first.current) movedOn = true
  }, [pathname])
  return null
}

export function DailyQuote() {
  const st = useT()
  const locale = useLocale()
  if (movedOn) return null
  const q = dailyQuote()
  const ko = locale === 'ko'
  return (
    <figure className="daily-quote">
      <figcaption className="dq-label">{st('오늘의 한마디')}</figcaption>
      {/* the day is computed on the server and again in the browser; they differ only across 00:00 KST */}
      <blockquote className="dq-text" suppressHydrationWarning>{ko ? q.ko : q.en}</blockquote>
      <p className="dq-by" suppressHydrationWarning>— {ko ? q.by.ko : q.by.en}</p>
    </figure>
  )
}
