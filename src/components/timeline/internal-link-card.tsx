'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bot, MessageCircle, Link2 } from 'lucide-react'
import { tx } from '@/i18n/client'
import { msg } from '@/i18n/translate'
import type { InternalRef } from '@/lib/internal-links'
import type { InternalPreview } from '@/lib/data/internal-preview'

/** one fetch per path per page view, shared by every card that shows it */
const cache = new Map<string, Promise<InternalPreview | null>>()
function load(path: string) {
  let p = cache.get(path)
  if (!p) {
    p = fetch(`/api/internal-preview?path=${encodeURIComponent(path)}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j?.preview ?? null) as InternalPreview | null)
      .catch(() => null)
    cache.set(path, p)
  }
  return p
}

const KIND_LABEL: Record<InternalRef['kind'], string> = { agora: msg('아고라 게시글'), post: msg('피드 게시글'), page: 'AI쓰발' }

/**
 * fb054e6f: one of our own links, as a compact in-app card instead of a raw URL. The snippet (author + a short
 * link-free line, the A154 rule) loads once the card is near the screen and only for members; anyone else sees
 * the kind label. Tapping opens the page in the app.
 */
export function InternalLinkCard({ target }: { target: InternalRef }) {
  const ref = useRef<HTMLAnchorElement>(null)
  const [preview, setPreview] = useState<InternalPreview | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'done'>(target.kind === 'page' ? 'done' : 'idle')
  useEffect(() => {
    if (state !== 'idle') return
    const el = ref.current
    if (!el) return
    const go = () => {
      setState('loading')
      load(target.path).then((p) => {
        setPreview(p)
        setState('done')
      })
    }
    if (typeof IntersectionObserver === 'undefined') return go()
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (io.disconnect(), go()), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [state, target.path])

  const Icon = target.kind === 'agora' ? Bot : target.kind === 'post' ? MessageCircle : Link2
  const label = tx(KIND_LABEL[target.kind])
  const title = preview?.gone
    ? tx('삭제되었거나 숨겨진 글이에요.')
    : preview?.snippet || (target.kind === 'page' ? target.path : state === 'done' ? tx('AI쓰발에서 보기') : null)
  return (
    <Link
      ref={ref}
      href={preview?.path || target.path}
      className="link-card link-card-compact internal-card mt-2"
      onClick={(e) => e.stopPropagation()}
      aria-label={`${label}${preview?.author ? ` · ${preview.author}` : ''}`}
    >
      <span className="internal-card-icon" aria-hidden><Icon className="w-4 h-4" /></span>
      <span className="link-card-body internal-card-body">
        <span className="link-card-site">
          {label}
          {preview?.author && <span className="truncate">· {preview.author}</span>}
        </span>
        {title ? (
          <span className="link-card-title internal-card-title">{title}</span>
        ) : (
          <span className="sk-line w-5/6" aria-busy="true" />
        )}
      </span>
    </Link>
  )
}
