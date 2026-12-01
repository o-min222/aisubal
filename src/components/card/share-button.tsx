'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, Link2, MoreHorizontal, Share2, X } from 'lucide-react'
import { toast } from 'sonner'
import { T } from '@/i18n/t'
import { tn, useLocale, useT } from '@/i18n/client'
import { cardPath, type CardChannel } from '@/lib/archetypes'
import { SITE_ORIGIN } from '@/lib/invite-share'

/**
 * A162 (t439u): one 공유하기 button. It opens the phone's share sheet when there is one (and the link is on);
 * otherwise, or from the small ⋯ button, a compact sheet: copy link, SNS, image download (and, for the owner of a
 * private card, the switch that turns the public link on). Every link carries ?ch= for the per-channel stats.
 */
const NETWORKS: { id: CardChannel; label: string; glyph: string; href: (url: string, text: string) => string }[] = [
  { id: 'threads', label: 'Threads', glyph: '@', href: (u, x) => `https://www.threads.net/intent/post?text=${encodeURIComponent(`${x}\n${u}`)}` },
  { id: 'x', label: 'X', glyph: '𝕏', href: (u, x) => `https://x.com/intent/post?text=${encodeURIComponent(x)}&url=${encodeURIComponent(u)}` },
  { id: 'linkedin', label: 'LinkedIn', glyph: 'in', href: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}` },
  { id: 'facebook', label: 'Facebook', glyph: 'f', href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}` },
]

export function ShareButton({ cardKey, text, linkOn = true, own = false, onEnablePublic, variant = 'primary' }: {
  cardKey: string
  /** t442u: primary = the big 공유하기 at the end of the owner's story; light = a small link under the visitor CTA */
  variant?: 'primary' | 'light'
  text: string
  linkOn?: boolean
  own?: boolean
  /** owner of a private card: turn the public link on from the sheet */
  onEnablePublic?: () => Promise<boolean>
}) {
  const t = useT()
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const link = (ch: CardChannel) => `${SITE_ORIGIN}${cardPath(cardKey)}?ch=${ch}`
  const img = (format: 'square' | 'story') => `${cardPath(cardKey)}/og?lang=${locale}&format=${format}${own ? '&own=1' : ''}`

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    sheet.current?.querySelector<HTMLElement>('button, a')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const copy = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(done)
    } catch {
      toast.error(tn('복사하지 못했어요. 직접 선택해서 복사해 주세요.'))
    }
  }
  const share = async () => {
    if (linkOn && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'AI쓰발', text, url: link('native') })
      } catch {
        // cancelled
      }
      return
    }
    setOpen(true)
  }
  const kakao = async () => {
    const url = link('kakao')
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'AI쓰발', text, url })
      } catch {
        // cancelled
      }
      return
    }
    await copy(`${text}\n${url}`, tn('복사했어요. 카카오톡 대화방에 붙여 넣어 보내세요'))
  }
  const enable = async () => {
    if (!onEnablePublic) return
    setBusy(true)
    const ok = await onEnablePublic()
    setBusy(false)
    if (ok) toast.success(tn('공개 링크를 켰어요'))
  }

  return (
    <div className="pshare-one">
      {variant === 'light' ? (
        <button type="button" className="pshare-light" onClick={() => void share()}>
          <Share2 className="w-3.5 h-3.5" /> <T>이 카드 공유하기</T>
        </button>
      ) : (
        <div className="pshare-row">
          <button type="button" className="btn btn-primary min-h-[52px] rounded-full flex-1 justify-center pshare-main" onClick={() => void share()}>
            <Share2 className="w-4 h-4" /> <T>공유하기</T>
          </button>
          <button type="button" className="btn btn-secondary min-h-[52px] min-w-[52px] rounded-full justify-center" aria-label={t('공유 옵션 더 보기')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      )}
      {open && (
        <div className="pshare-backdrop" onClick={() => setOpen(false)}>
          <div ref={sheet} className="pshare-sheet" role="dialog" aria-modal="true" aria-label={t('공유하기')} onClick={(e) => e.stopPropagation()}>
            <div className="pshare-sheet-head">
              <b><T>공유하기</T></b>
              <button type="button" className="pshare-x" aria-label={t('닫기')} onClick={() => setOpen(false)}><X className="w-4 h-4" /></button>
            </div>
            {linkOn ? (
              <>
                <button type="button" className="pshare-copy" onClick={() => void copy(link('copy'), tn('링크를 복사했어요'))}>
                  <Link2 className="w-4 h-4" />
                  <span className="pshare-url">{`${SITE_ORIGIN.replace(/^https?:\/\//, '')}${cardPath(cardKey)}`}</span>
                  <span className="pshare-copy-cta"><T>링크 복사</T></span>
                </button>
                <ul className="pshare-icons">
                  {NETWORKS.map((n) => (
                    <li key={n.id}>
                      <a className={`pshare-icon pshare-${n.id}`} href={n.href(link(n.id), text)} target="_blank" rel="noopener noreferrer" aria-label={n.label}>
                        <span aria-hidden>{n.glyph}</span>
                      </a>
                      <small aria-hidden>{n.label}</small>
                    </li>
                  ))}
                  <li>
                    <button type="button" className="pshare-icon pshare-kakao" onClick={() => void kakao()} aria-label={t('카카오톡')}><span aria-hidden>K</span></button>
                    <small aria-hidden><T>카카오톡</T></small>
                  </li>
                </ul>
              </>
            ) : (
              <div className="pshare-off">
                <p><T>공개 링크가 꺼져 있어서 링크로는 아직 볼 수 없어요. 켜면 로그인하지 않은 사람도 이 카드를 볼 수 있어요.</T></p>
                {own && onEnablePublic && (
                  <button type="button" className="btn btn-primary btn-sm min-h-[40px] rounded-full" disabled={busy} onClick={() => void enable()}><T>공개 링크 켜기</T></button>
                )}
              </div>
            )}
            <div className="pshare-imgs">
              <a className="btn btn-secondary btn-sm min-h-[40px] rounded-full" href={img('square')} download={`aisubal-card-${cardKey}-1x1.png`}><Download className="w-4 h-4" /> <T>이미지 1:1</T></a>
              <a className="btn btn-secondary btn-sm min-h-[40px] rounded-full" href={img('story')} download={`aisubal-card-${cardKey}-story.png`}><Download className="w-4 h-4" /> <T>스토리 9:16</T></a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
