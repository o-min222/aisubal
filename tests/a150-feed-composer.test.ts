import { describe, expect, it, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { addPendingPost, pendingPostsFor, pendingTimelinePost, settlePendingPosts } from '@/lib/pending-posts'
import { pendingKey } from '@/lib/pending-rules'

const read = (p: string) => readFileSync(p, 'utf8')
const me = { id: 'm1', displayName: '콜린', avatarUrl: null }

describe('A150 · a just-sent post shows at once', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.advanceTimersByTime(120_000)
    settlePendingPosts([])
    vi.useRealTimers()
  })

  it('builds the card from the composer state, with the real id and ready link previews', () => {
    const p = pendingTimelinePost({
      id: 'p1',
      me,
      body: 'hello https://example.com',
      imageUrl: 'blob:x',
      isQuestion: true,
      visibility: 'members',
      agentsAllowed: true,
      previews: [
        { url: 'https://example.com', title: 'Ex', description: null, image: null, site_name: 'ex', favicon: null, link_type: 'article' },
        { url: 'https://loading.example', loading: true },
      ],
    })
    expect(p).toMatchObject({ id: 'p1', parentId: null, imageUrl: 'blob:x', isQuestion: true, isMine: true, likeCount: 0, replyCount: 0 })
    expect(p.author).toMatchObject({ kind: 'member', id: 'm1', name: '콜린' })
    expect(p.linkPreviews).toEqual([{ url: 'https://example.com', title: 'Ex', description: null, image: null, siteName: 'ex', favicon: null, linkType: 'article' }])
  })

  it('a group-identity post shows as the group', () => {
    const p = pendingTimelinePost({ id: 'p2', me, body: 'x', asGroup: { id: 'g1', name: '그룹' }, groupId: 'g1' })
    expect(p.author).toMatchObject({ kind: 'group', id: 'group_g1', name: '그룹' })
    expect(pendingKey('g1')).toBe('group:g1')
    expect(pendingKey()).toBe('feed')
  })

  it('is dropped once the server list has it, or after the TTL', () => {
    vi.useFakeTimers()
    addPendingPost('feed', pendingTimelinePost({ id: 'a', me, body: 'a' }))
    addPendingPost('feed', pendingTimelinePost({ id: 'b', me, body: 'b' }))
    addPendingPost('group:g1', pendingTimelinePost({ id: 'c', me, body: 'c' }))
    expect(pendingPostsFor('feed').map((p) => p.id)).toEqual(['b', 'a'])
    expect(pendingPostsFor('group:g1').map((p) => p.id)).toEqual(['c'])
    settlePendingPosts(['a'])
    expect(pendingPostsFor('feed').map((p) => p.id)).toEqual(['b'])
    // re-adding the same id doesn't duplicate it
    addPendingPost('feed', pendingTimelinePost({ id: 'b', me, body: 'b' }))
    expect(pendingPostsFor('feed')).toHaveLength(1)
    vi.advanceTimersByTime(61_000)
    settlePendingPosts([])
    expect(pendingPostsFor('feed')).toEqual([])
    expect(pendingPostsFor('group:g1')).toEqual([])
    vi.useRealTimers()
  })

  it('both composers add the pending card for root posts; the feed and group timelines render it', () => {
    const quick = read('src/components/feed/quick-composer.tsx')
    expect(quick).toContain('addPendingPost(')
    const full = read('src/components/feed/composer.tsx')
    expect(full).toMatch(/if \(!isReply && data\.id\) \{\s+addPendingPost\(/)
    expect(read('src/components/feed/feed-board.tsx')).toContain('<PendingPosts')
    expect(read('src/app/(app)/feed/page.tsx')).toContain('pendingKey={pendingKey()}')
    expect(read('src/app/(app)/groups/[slug]/page.tsx')).toContain('pendingKey={pendingKey(groupId)}')
  })
})

describe('A150 · the quick composer attaches an image and previews links itself', () => {
  const quick = read('src/components/feed/quick-composer.tsx')
  it('has an image button in the field, keeps the image (no jump to the full composer) and sends it', () => {
    expect(quick).toContain('className="qc-attach"')
    expect(quick).toContain('const attach = useImageAttach(null)')
    expect(quick).toContain('imagePath: image.path')
  })
  it('shows link previews and sends their urls', () => {
    expect(quick).toContain('useLinkPreviews(body)')
    expect(quick).toContain('<LinkCarousel')
    expect(quick).toContain('urls: previews.urls')
  })
  it('reserves the send slot so the field width never changes while typing', () => {
    expect(quick).toContain('data-idle={!body.trim() || undefined}')
    expect(read('src/app/globals.css')).toContain('.qc-send[data-idle] { visibility: hidden; }')
  })
})
