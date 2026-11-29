'use client'

import { useEffect } from 'react'

/**
 * A149: holds the tab title where Next's metadata can't — a notFound() render keeps the matched route's
 * (or the root layout's) title and re-applies it after hydration, so this sets the title and puts it back
 * whenever the head's <title> changes while mounted. Leaving puts the previous title back unless the next page set one.
 */
export function DocumentTitle({ title }: { title: string }) {
  useEffect(() => {
    const before = document.title
    const hold = () => {
      if (document.title !== title) document.title = title
    }
    hold()
    const watch = new MutationObserver(hold)
    watch.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => {
      watch.disconnect()
      // the next page may already have set its own title; only undo ours
      if (document.title === title) document.title = before
    }
  }, [title])
  return null
}
