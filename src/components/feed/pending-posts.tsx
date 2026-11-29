'use client'

import { useEffect, type ReactNode } from 'react'
import { PostCard } from '@/components/timeline/post-card'
import { postApi, postHref, type FeedMode } from '@/lib/feed-mode'
import { settlePendingPosts, usePendingPosts } from '@/lib/pending-posts'

/** A150: posts accepted a moment ago, above the server-rendered list until it includes them. */
export function PendingPosts({
  pendingKey,
  serverIds,
  mode = 'feed',
  stream = true,
  fallback = null,
}: {
  pendingKey: string
  serverIds: string[]
  mode?: FeedMode
  stream?: boolean
  /** shown while nothing is pending (an empty timeline's placeholder) */
  fallback?: ReactNode
}) {
  const pending = usePendingPosts(pendingKey)
  const idsKey = serverIds.join(',')
  useEffect(() => {
    settlePendingPosts(idsKey ? idsKey.split(',') : [])
  }, [idsKey])
  const shown = pending.filter((p) => !serverIds.includes(p.id))
  if (shown.length === 0) return fallback
  return (
    <div className={`timeline-list pending-posts${stream ? ' timeline-stream' : ''}`}>
      {shown.map((p) => (
        <PostCard key={p.id} post={p} href={postHref(mode, p.id)} replyHref={postHref(mode, p.id)} likeEndpoint={postApi(mode, p.id, 'like')} likersEndpoint={postApi(mode, p.id, 'likers')} />
      ))}
    </div>
  )
}
