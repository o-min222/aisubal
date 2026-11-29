'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { tx } from '@/i18n/client'

function blockMenu(e: { preventDefault: () => void }) {
  e.preventDefault()
}

/**
 * A115/A150: view-only full-size image for any post image (feed cards, thread). Pinch/wheel zoom; close with X,
 * backdrop/image tap, swipe down (the image follows the finger), or Esc. Focus moves to the close button and
 * returns to the image that opened it; Tab stays inside. Motion is skipped under prefers-reduced-motion (CSS).
 */
function ImageLightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  /** swipe-down distance at scale 1 (the image follows it; the backdrop fades) */
  const [pull, setPull] = useState(0)
  const [dragging, setDragging] = useState(false)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean; pinch: number | null } | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const scaleRef = useRef(1)
  const moved = useRef(false)
  useEffect(() => {
    scaleRef.current = scale
  }, [scale])

  const close = useCallback(() => onClose(), [onClose])

  useEffect(() => {
    const prev = document.body.style.overflow
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'
    document.body.classList.add('img-lb-open')
    closeBtn.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      // the close button is the only control: keep keyboard focus in the dialog
      else if (e.key === 'Tab') {
        e.preventDefault()
        closeBtn.current?.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      document.body.classList.remove('img-lb-open')
      window.removeEventListener('keydown', onKey)
      opener?.focus({ preventScroll: true })
    }
  }, [close])

  function onPointerDown(e: React.PointerEvent) {
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      // the pointer is already gone (or synthetic); the gesture still works without capture
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    setDragging(true)
    if (pointers.current.size === 1) {
      drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false, pinch: null }
      moved.current = false
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      drag.current = { x: 0, y: 0, px: pan.x, py: pan.y, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) }
      moved.current = true
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const d = drag.current
    if (!d) return
    if (pointers.current.size === 2 && d.pinch) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const next = Math.min(4, Math.max(1, scaleRef.current * (dist / d.pinch)))
      d.pinch = dist
      d.moved = true
      moved.current = true
      setScale(next)
      return
    }
    if (pointers.current.size === 1) {
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        d.moved = true
        moved.current = true
      }
      if (scaleRef.current > 1) setPan({ x: d.px + dx, y: d.py + dy })
      else setPull(Math.max(0, dy))
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId)
    const d = drag.current
    if (pointers.current.size === 0) {
      drag.current = null
      setDragging(false)
      if (d && !d.moved && scaleRef.current <= 1) close()
      else if (d && scaleRef.current <= 1 && d.moved) {
        const dy = e.clientY - d.y
        if (dy > 80) close()
      }
      if (scaleRef.current <= 1) setPan({ x: 0, y: 0 })
      setPull(0)
    }
  }

  function onWheel(e: React.WheelEvent) {
    e.preventDefault()
    const next = Math.min(4, Math.max(1, scaleRef.current * (e.deltaY < 0 ? 1.12 : 0.9)))
    setScale(next)
    if (next <= 1) setPan({ x: 0, y: 0 })
  }

  const node = (
    <div
      className={`img-lb${dragging ? ' is-dragging' : ''}`}
      style={pull ? { backgroundColor: `rgba(0,0,0,${Math.max(0.35, 1 - pull / 400)})` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={tx('이미지 크게 보기')}
      onContextMenu={blockMenu}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <button ref={closeBtn} type="button" className="img-lb-x" onClick={close} aria-label={tx('이미지 보기 닫기')}>
        <X className="w-5 h-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="img-lb-img"
        draggable={false}
        onContextMenu={blockMenu}
        onDragStart={blockMenu}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        style={{ transform: `translate(${pan.x}px, ${pan.y + pull}px) scale(${scale})` }}
      />
    </div>
  )
  return createPortal(node, document.body)
}

export function ExpandableImage({
  src,
  className,
  alt = '',
}: {
  src: string
  className?: string
  alt?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="tc-image-open" onClick={() => setOpen(true)} aria-label={tx('이미지 크게 보기')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          className={className}
          draggable={false}
          onContextMenu={blockMenu}
          onDragStart={blockMenu}
        />
      </button>
      {open ? <ImageLightbox src={src} alt={alt} onClose={() => setOpen(false)} /> : null}
    </>
  )
}
