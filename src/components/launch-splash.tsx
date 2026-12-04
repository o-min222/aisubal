import { getLocale, getT } from '@/i18n/server'
import { dailyQuote } from '@/lib/daily-quote'

/**
 * t447u: the launch splash markup (see src/lib/launch-splash.ts). Hidden by CSS unless the <head> script marked the
 * document with data-splash. Today's quote is picked here on the server (KST day), so nothing loads in the browser.
 */
export async function LaunchSplash() {
  const [locale, t] = await Promise.all([getLocale(), getT()])
  const q = dailyQuote()
  const ko = locale === 'ko'
  return (
    <div className="launch-splash" aria-hidden="true">
      {/* the installed app's icon, as the OS splash shows it */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ls-mark" src="/icons/icon-512.png" width={112} height={112} alt="" decoding="async" />
      <figure className="ls-quote">
        <figcaption className="ls-label">{t('오늘의 한마디')}</figcaption>
        <blockquote className="ls-text">{ko ? q.ko : q.en}</blockquote>
        <p className="ls-by">— {ko ? q.by.ko : q.by.en}</p>
      </figure>
    </div>
  )
}
