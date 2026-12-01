'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { GripVertical } from 'lucide-react'
import { toast } from 'sonner'
import { ToolIcon } from '@/components/tools/tool-icon'
import { useDragSort } from '@/hooks/use-drag-sort'
import { moveItem } from '@/lib/profile-stack'
import { T } from '@/i18n/t'
import { tn } from '@/i18n/client'

type MyTool = { id: string; name: string; iconUrl: string | null; href: string; typeLabel: string; users: number }

/** keyboard moves save once the arrows pause */
const SAVE_DELAY_MS = 600

/**
 * '내가 쓰는 것' on a profile. 40c9a12b: no separate 순서 바꾸기 mode — the owner moves the cards themselves, the same
 * way as the profile chips (useDragSort, A90/A94): drag with the mouse, long-press then drag on touch, or arrow keys
 * on a focused card. Each drop saves the order (tool_users.position, 0126); a tap still opens the tool.
 */
export function MyToolsList({ tools: initial, editable }: { tools: MyTool[]; editable: boolean }) {
  const router = useRouter()
  const hintId = useId()
  const [draft, setDraft] = useState<MyTool[] | null>(null)
  const sameOrder = (a: MyTool[], b: MyTool[]) => a.length === b.length && a.every((t, i) => t.id === b[i].id)
  // the draft shows until the server order catches up
  const tools = draft && !sameOrder(draft, initial) ? draft : initial
  const latest = useRef(tools)
  useEffect(() => { latest.current = tools }, [tools])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const sortable = editable && initial.length > 1

  async function save() {
    const next = latest.current
    if (sameOrder(next, initial)) return
    const res = await fetch('/api/profile/tools-order', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: next.map((t) => t.id) }) }).catch(() => null)
    if (!res?.ok) {
      setDraft(null)
      return toast.error(tn('순서를 저장하지 못했어요.'))
    }
    router.refresh()
  }
  const sort = useDragSort(
    'my-tools',
    (from, to) => setDraft((cur) => moveItem(cur && !sameOrder(cur, initial) ? cur : initial, from, to)),
    () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => void save(), SAVE_DELAY_MS)
    },
  )

  const meta = (t: MyTool) => (
    <span className="min-w-0">
      <span className="block text-sm font-medium text-n-111 truncate">{t.name}</span>
      <span className="block text-[11.5px] text-n-888 truncate">
        <T>{t.typeLabel}</T>
        {t.users > 1 ? <> · <T s="{n}명이 써요" vars={{ n: t.users }} /></> : ''}
      </span>
    </span>
  )

  return (
    <>
      {sortable && (
        <p id={hintId} className="my-tools-hint"><T>카드를 끌어서 순서를 바꿀 수 있어요 · 터치는 길게 누른 뒤 끌고, 키보드는 화살표 키</T></p>
      )}
      <ul className={`profile-tools${sortable ? ' is-sortable' : ''}`} style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 150px), 1fr))' }}>
        {tools.map((t, i) => (
          <li key={t.id} className={`min-w-0${sortable && sort.dragIdx === i ? ' pe-dragging' : ''}`} {...(sortable ? sort.item(i) : {})}>
            <Link
              href={t.href}
              className={`profile-tool min-w-0${sortable ? ' my-tool-sort' : ''}`}
              {...(sortable
                ? {
                    'data-sort-focus': '',
                    'aria-keyshortcuts': 'ArrowUp ArrowDown ArrowLeft ArrowRight',
                    'aria-describedby': hintId,
                    draggable: false,
                    onDragStart: (e: React.DragEvent) => e.preventDefault(),
                    onClick: (e: React.MouseEvent) => { if (sort.wasDrag()) e.preventDefault() },
                  }
                : {})}
            >
              {sortable && <span className="my-tool-grip" aria-hidden><GripVertical className="w-4 h-4" /></span>}
              <ToolIcon name={t.name} iconUrl={t.iconUrl} dim="w-9 h-9" />
              {meta(t)}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
