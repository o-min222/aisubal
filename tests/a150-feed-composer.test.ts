import { describe, expect, it, beforeEach, vi } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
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

  it('the composer adds the pending card for root posts; the feed and group timelines render it', () => {
    const full = read('src/components/feed/composer.tsx')
    expect(full).toMatch(/if \(!isReply && data\.id\) \{\s+addPendingPost\(/)
    expect(read('src/components/feed/feed-board.tsx')).toContain('<PendingPosts')
    expect(read('src/app/(app)/feed/page.tsx')).toContain('pendingKey={pendingKey()}')
    expect(read('src/app/(app)/groups/[slug]/page.tsx')).toContain('pendingKey={pendingKey(groupId)}')
  })
})

describe('A153 · one new-post form', () => {
  const c = read('src/components/feed/composer.tsx')
  it('the feed uses the shared composer; the quick composer and its modes are gone', () => {
    expect(existsSync('src/components/feed/quick-composer.tsx')).toBe(false)
    const feed = read('src/app/(app)/feed/page.tsx')
    expect(feed).toContain('<Composer me={{ ...composerIdentity(state.member), groupIdentities }} className="feed-composer" />')
    expect(feed).not.toMatch(/QuickComposer/)
    expect(read('src/app/globals.css')).not.toMatch(/\.qc[-\s{]/)
  })
  it('one image button, link previews sent as urls, one placeholder, starts one line tall', () => {
    expect(c.match(/<ImagePlus/g)).toHaveLength(1)
    expect(c).toContain('useLinkPreviews(')
    expect(c).toContain('<LinkCarousel')
    expect(c).toContain('tr(FEED_PLACEHOLDER)')
    expect(c).toContain('rows={1}')
  })
  it('질문해요 appears once (as a chip), starters do not duplicate the image button', () => {
    expect(c.match(/<T>질문해요<\/T>/g)).toHaveLength(1)
    expect(read('src/lib/quick-post-rules.ts')).not.toMatch(/스크린샷 한 장|'shot'/)
  })
})
