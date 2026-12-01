'use client'

import { Download, Link2, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { T } from '@/i18n/t'
import { tn, useLocale } from '@/i18n/client'
import { cardPath } from '@/lib/archetypes'

/** A155: copy link · native share sheet · save the card image (the OG PNG) */
export function CardShare({ cardKey, teaser }: { cardKey: string; teaser: string }) {
  const locale = useLocale()
  const url = () => new URL(cardPath(cardKey), window.location.origin).toString()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url())
      toast.success(tn('링크를 복사했어요'))
    } catch {
      /* clipboard blocked */
    }
  }
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'AI쓰발', text: teaser, url: url() })
      else await copy()
    } catch {
      /* cancelled */
    }
  }
  return (
    <div className="pcard-share">
      <button type="button" className="btn btn-primary btn-sm min-h-[40px] rounded-full" onClick={() => void share()}>
        <Share2 className="w-4 h-4" /> <T>공유</T>
      </button>
      <button type="button" className="btn btn-secondary btn-sm min-h-[40px] rounded-full" onClick={() => void copy()}>
        <Link2 className="w-4 h-4" /> <T>링크 복사</T>
      </button>
      <a className="btn btn-secondary btn-sm min-h-[40px] rounded-full" href={`${cardPath(cardKey)}/og?lang=${locale}`} download={`aisubal-card-${cardKey}.png`}>
        <Download className="w-4 h-4" /> <T>이미지 저장</T>
      </a>
    </div>
  )
}
