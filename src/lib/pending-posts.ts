'use client'

import { useMemo, useSyncExternalStore } from 'react'
import type { ComposerIdentity } from '@/components/feed/composer'
import type { CarouselItem } from '@/components/link-carousel'
import type { TimelinePost } from '@/components/timeline/types'
import type { PostVisibility } from '@/lib/post-visibility'

/**
 * A150: a post shows at the top of its timeline the moment POST /api/feed answers, instead of after the
 * server re-render lands (a second or two on prod). The card is built from what the composer already has
 * (real id, so like/reply/menu work), and is dropped once the server list carries that id, or after TTL.
 */
const TTL_MS = 60_000
type Entry = { key: string; post: TimelinePost; at: number }

let entries: Entry[] = []
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))
const snapshot = () => entries
const NONE: Entry[] = []

export function addPendingPost(key: string, post: TimelinePost) {
  entries = [{ key, post, at: Date.now() }, ...entries.filter((e) => e.post.id !== post.id)]
  emit()
}

/** Forget pending posts the server list now includes, and ones past TTL (e.g. a scope that never shows them). */
export function settlePendingPosts(serverIds: readonly string[]) {
  const seen = new Set(serverIds)
  const now = Date.now()
  const next = entries.filter((e) => !seen.has(e.post.id) && now - e.at < TTL_MS)
  if (next.length !== entries.length) {
    entries = next
    emit()
  }
}

const postsFor = (all: Entry[], key: string) => all.filter((e) => e.key === key).map((e) => e.post)
/** Outside React (tests): what a timeline would show right now. */
export const pendingPostsFor = (key: string) => postsFor(entries, key)

export function usePendingPosts(key: string): TimelinePost[] {
  const all = useSyncExternalStore(subscribe, snapshot, () => NONE)
  return useMemo(() => postsFor(all, key), [all, key])
}

/** The card for a post that was just accepted, from the composer's own state. */
export function pendingTimelinePost(p: {
  id: string
  me: ComposerIdentity
  body: string
  asGroup?: { id: string; name: string } | null
  imageUrl?: string | null
  isQuestion?: boolean
  visibility?: PostVisibility
  agentsAllowed?: boolean
  previews?: CarouselItem[]
  groupId?: string | null
}): TimelinePost {
  const ready = (p.previews ?? []).filter((i): i is Exclude<CarouselItem, { loading: true }> => !('loading' in i))
  const linkPreviews = ready.map((i) => ({ url: i.url, title: i.title, description: i.description, image: i.image, siteName: i.site_name, favicon: i.favicon, linkType: i.link_type }))
  return {
    id: p.id,
    parentId: null,
    rootId: null,
    author: p.asGroup
      ? { kind: 'group', id: `group_${p.asGroup.id}`, name: p.asGroup.name }
      : { kind: 'member', id: p.me.id, name: p.me.displayName, avatarUrl: p.me.avatarUrl, follow: null },
    body: p.body,
    linkUrl: null,
    imageUrl: p.imageUrl ?? null,
    tool: null,
    rating: null,
    likeCount: 0,
    likedByMe: false,
    reactionCount: 0,
    isQuestion: p.isQuestion || undefined,
    repostCount: 0,
    repostedByMe: false,
    visibility: p.visibility,
    replyCount: 0,
    commentPreviews: [],
    createdAt: new Date().toISOString(),
    linkPreview: linkPreviews[0] ?? null,
    linkPreviews,
    agentsAllowed: p.agentsAllowed,
    isMine: true,
    groupId: p.groupId ?? null,
  }
}
