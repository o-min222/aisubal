'use client'

import { Download, Link2, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { T } from '@/i18n/t'
import { tn, useLocale, useT } from '@/i18n/client'
import { cardPath, type CardChannel } from '@/lib/archetypes'
import { SITE_ORIGIN } from '@/lib/invite-share'

/**
 * A155/A156: share a card anywhere. Each button's link carries ?ch= so /me/card can count visits and waitlist
 * sign-ups per channel (the card key itself is the referral). Intents: Threads, X, LinkedIn, Facebook.
 * KakaoTalk: no Kakao JS app key is configured, so it uses the phone's share sheet (pick KakaoTalk there) or
 * copies the text + link to paste into a chat. Images: 1:1 and 9:16 (Instagram story) PNGs from next/og.
 */
const NETWORKS: { id: CardChannel; label: string; glyph: string; href: (url: string, text: string) => string }[] = [
  { id: 'threads', label: 'Threads', glyph: '@', href: (u, x) => `https://www.threads.net/intent/post?text=${encodeURIComponent(`${x}\n${u}`)}` },
  { id: 'x', label: 'X', glyph: '𝕏', href: (u, x) => `https://x.com/intent/post?text=${encodeURIComponent(x)}&url=${encodeURIComponent(u)}` },
  { id: 'linkedin', label: 'LinkedIn', glyph: 'in', href: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}` },
  { id: 'facebook', label: 'Facebook', glyph: 'f', href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}` },
]

export function CardShare({ cardKey, text, linkOn = true, own = false }: { cardKey: string; text: string; linkOn?: boolean; own?: boolean }) {
  const t = useT()
  const locale = useLocale()
  // the public origin (stable on server and client; crawlers and other apps need the real site)
  const link = (ch: CardChannel) => `${SITE_ORIGIN}${cardPath(cardKey)}?ch=${ch}`
  const copy = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(done)
      return true
    } catch {
      return false
    }
  }
  const native = async (ch: CardChannel) => {
    const url = link(ch)
    try {
      if (navigator.share) return void (await navigator.share({ title: 'AI쓰발', text, url }))
    } catch {
      return // cancelled
    }
    await copy(`${text}\n${url}`, tn('공유 문구와 링크를 복사했어요'))
  }
  const kakao = async () => {
    const url = link('kakao')
    try {
      if (navigator.share) return void (await navigator.share({ title: 'AI쓰발', text, url }))
    } catch {
      return
    }
    await copy(`${text}\n${url}`, tn('복사했어요. 카카오톡 대화방에 붙여 넣어 보내세요'))
  }
  const img = (format: 'square' | 'story') => `${cardPath(cardKey)}/og?lang=${locale}&format=${format}${own ? '&own=1' : ''}`

  return (
    <section className="pshare" aria-label={t('공유하기')}>
      {linkOn && (
        <>
          <p className="pshare-text">{text}</p>
          <ul className="pshare-grid">
            {NETWORKS.map((n) => (
              <li key={n.id}>
                <a className={`pshare-btn pshare-${n.id}`} href={n.href(link(n.id), text)} target="_blank" rel="noopener noreferrer">
                  <span className="pshare-glyph" aria-hidden>{n.glyph}</span>
                  <span>{n.label}</span>
                </a>
              </li>
            ))}
            <li>
              <button type="button" className="pshare-btn pshare-kakao" onClick={() => void kakao()}>
                <span className="pshare-glyph" aria-hidden>K</span>
                <span><T>카카오톡</T></span>
              </button>
            </li>
            <li>
              <button type="button" className="pshare-btn" onClick={() => void copy(link('copy'), tn('링크를 복사했어요'))}>
                <span className="pshare-glyph" aria-hidden><Link2 className="w-4 h-4" /></span>
                <span><T>링크 복사</T></span>
              </button>
            </li>
            <li>
              <button type="button" className="pshare-btn" onClick={() => void native('native')}>
                <span className="pshare-glyph" aria-hidden><Share2 className="w-4 h-4" /></span>
                <span><T>더 보기</T></span>
              </button>
            </li>
          </ul>
        </>
      )}
      <div className="pshare-images">
        <a className="btn btn-secondary btn-sm min-h-[40px] rounded-full" href={img('square')} download={`aisubal-card-${cardKey}-1x1.png`}>
          <Download className="w-4 h-4" /> <T>이미지 저장 1:1</T>
        </a>
        <a className="btn btn-secondary btn-sm min-h-[40px] rounded-full" href={img('story')} download={`aisubal-card-${cardKey}-story.png`}>
          <Download className="w-4 h-4" /> <T>스토리용 9:16</T>
        </a>
      </div>
    </section>
  )
}
