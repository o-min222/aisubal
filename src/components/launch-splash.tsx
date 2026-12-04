import { getLocale, getT } from '@/i18n/server'
import { dailyQuote } from '@/lib/daily-quote'
import { SPLASH_THEME_ICON, squirclePath } from '@/lib/launch-splash'
import { SPLASH_ICON_URI } from '@/lib/launch-splash-icon'

/**
 * t447u/t449u: the launch splash markup (see src/lib/launch-splash.ts). Hidden unless the <head> script marked the
 * document with data-splash. Today's quote is picked here on the server (KST day); the icon is inlined so it is in
 * the first paint, exactly like the system launch screen it continues. The squircle mask is in bounding-box units so it
 * fits either icon size.
 */
export async function LaunchSplash() {
  const [locale, t] = await Promise.all([getLocale(), getT()])
  const q = dailyQuote()
  const ko = locale === 'ko'
  const px = Math.round(SPLASH_THEME_ICON)
  return (
    <div className="launch-splash" aria-hidden="true">
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <clipPath id="ls-squircle" clipPathUnits="objectBoundingBox">
          <path d={squirclePath(1)} />
        </clipPath>
      </svg>
      <span className="ls-ring" />
      {/* eslint-disable-next-line @next/next/no-img-element -- inline data URI, must paint with the HTML */}
      <img className="ls-mark" src={SPLASH_ICON_URI} width={px} height={px} alt="" decoding="sync" />
      <figure className="ls-quote">
        <figcaption className="ls-label">{t('오늘의 한마디')}</figcaption>
        <blockquote className="ls-text">{ko ? q.ko : q.en}</blockquote>
        <p className="ls-by">— {ko ? q.by.ko : q.by.en}</p>
      </figure>
    </div>
  )
}
