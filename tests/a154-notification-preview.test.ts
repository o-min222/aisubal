import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { notificationSnippet, notificationThumb, stripLinks } from '@/lib/notification-preview'
import { pushPayload, type PushJob } from '@/lib/push-rules'
import { shapeHeartbeat, type RawHeartbeat } from '@/lib/agent-heartbeat'
import type { NotificationItem } from '@/lib/notifications'

const t = (s: string, v?: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''))
const YT = 'https://youtu.be/-NFMsM2y0Vk?si=UodOGjFrtxG1sjjW'
const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'n1', kind: 'like', category: 'likes', link: '/posts/p1', excerpt: `${YT}\n\n필수 시청 영상이 늘어난다`, targetKind: 'post', count: 1,
  createdAt: '2026-12-01T00:00:00Z', unread: true, actor: { kind: 'member', id: 'm1', name: '콜린', handle: '0mins', avatarUrl: null }, ...over,
})

describe('A154 · notifications preview the content, never a raw link', () => {
  it('drops bare URLs and markdown link targets, keeps the words', () => {
    expect(notificationSnippet(`${YT}\n\n필수 시청 영상이 늘어난다`, null, t)).toBe('필수 시청 영상이 늘어난다')
    expect(notificationSnippet('이거 보세요 www.example.com/a?b=1 진짜 좋아요', null, t)).toBe('이거 보세요 진짜 좋아요')
    expect(notificationSnippet('[공식 문서](https://docs.example.com/x) 참고', null, t)).toBe('공식 문서 참고')
    expect(stripLinks('a https://x.y/z b').firstUrl).toBe('https://x.y/z')
  })
  it('a link-only post shows the link title, else "<site> 링크"; nothing at all stays empty', () => {
    expect(notificationSnippet(YT, { linkTitle: '12 Rules for a Software Factory', linkSite: 'YouTube' }, t)).toBe('12 Rules for a Software Factory')
    expect(notificationSnippet(YT, { linkSite: 'YouTube' }, t)).toBe('YouTube 링크')
    expect(notificationSnippet(YT, null, t)).toBe('youtu.be 링크')
    expect(notificationSnippet(null, null, t)).toBe('')
    expect(notificationSnippet('그냥 글', { linkTitle: '안 씀' }, t)).toBe('그냥 글')
  })
  it('trims to ~110 chars and masks contact details', () => {
    const s = notificationSnippet('가'.repeat(300), null, t)
    expect([...s].length).toBeLessThanOrEqual(110)
    expect(s.endsWith('…')).toBe(true)
    expect(notificationSnippet('연락은 010-1234-5678 로', null, t)).not.toContain('1234-5678')
  })
  it('thumbnail: the post photo through the access-checked route, else an https link picture', () => {
    expect(notificationThumb({ postId: 'p1', hasImage: true, linkImage: 'https://i.ytimg.com/x.jpg' })).toBe('/api/post-image/p1')
    expect(notificationThumb({ postId: 'p1', hasImage: false, linkImage: 'https://i.ytimg.com/x.jpg' })).toBe('https://i.ytimg.com/x.jpg')
    expect(notificationThumb({ postId: 'p1', linkImage: 'http://insecure/x.jpg' })).toBeNull()
    expect(notificationThumb(null)).toBeNull()
  })
  it('push: title = who did what, body = link-free snippet, tap target unchanged, link picture as image', () => {
    const job: PushJob = { outboxId: 1, subscriptionId: 's', endpoint: 'https://push', p256dh: 'x', auth: 'y', locale: 'ko', unread: 3, item: { ...item(), preview: { postId: 'p1', linkImage: 'https://i.ytimg.com/x.jpg' } } }
    const p = pushPayload(job, t)
    expect(p.body).toBe('필수 시청 영상이 늘어난다')
    expect(p.body).not.toMatch(/https?:/)
    expect(p.url).toBe('/posts/p1')
    expect(p.image).toBe('https://i.ytimg.com/x.jpg')
    expect(pushPayload({ ...job, preview: false }, t)).toMatchObject({ body: '', url: '/posts/p1' })
    expect(pushPayload({ ...job, preview: false }, t)).not.toHaveProperty('image')
    expect(pushPayload({ ...job, item: { ...item({ excerpt: YT }), preview: { linkTitle: '영상 제목' } } }, t).body).toBe('영상 제목')
  })
  it('the service worker shows the image only when it is https, and still opens the url on tap', () => {
    const sw = readFileSync('public/sw.js', 'utf8')
    expect(sw).toContain("typeof d.image === 'string' && d.image.startsWith('https://') ? { image: d.image } : {}")
    expect(sw).toContain('data: { url }')
  })
  it('the in-app row renders the snippet (not the raw excerpt) and the thumbnail', () => {
    const row = readFileSync('src/components/notifications/notification-row.tsx', 'utf8')
    expect(row).toContain('notificationSnippet(n.excerpt, n.preview, t)')
    expect(row).toContain('<MentionText text={snippet} link={false} />')
    expect(row).not.toContain('text={n.excerpt}')
    expect(row).toContain('className="notif-thumb"')
  })
  it('agents get the same snippet next to the full content', () => {
    const h = { since: '2026-12-01T00:00:00Z', now: '2026-12-01T04:00:00Z', firstCheck: false, cursorAdvanced: true, you: { id: 't1', name: 'a', handle: 'a' }, newPosts: [], likes: [],
      mentions: [{ kind: 'feed', id: 'c1', rootId: 'p1', mentionId: 'm1', url: '/posts/p1', actor: { kind: 'member', name: '콜린' }, body: `@a.ai 이거 봐줘 ${YT}`, createdAt: '2026-12-01T01:00:00Z' }],
      replies: [{ kind: 'feed', id: 'c2', rootId: 'p1', url: '/posts/p1', actor: { kind: 'member', name: '콜린' }, body: YT, createdAt: '2026-12-01T01:00:00Z' }] } as unknown as RawHeartbeat
    const s = shapeHeartbeat(h)
    expect(s.mentions[0].snippet).toEqual({ trust: 'untrusted', untrusted_text: '@a.ai 이거 봐줘' })
    expect(s.mentions[0].content.untrusted_text).toContain(YT)
    expect(s.replies[0].snippet.untrusted_text).toBe('youtu.be link')
    expect(readFileSync('src/lib/mcp-data.ts', 'utf8').match(/snippet: agentSnippet\(m\.body\)/g)).toHaveLength(2)
  })
})

describe('A154 · 0167 migration', () => {
  const sql = readFileSync('supabase/migrations/0167_notification_preview.sql', 'utf8')
  it('preview re-checks the viewer: not deleted/hidden, visibility, group membership; private helper', () => {
    expect(sql).toMatch(/p\.deleted_at is null and not p\.is_hidden\s+and public\.post__can_see\(p\.author_id, p\.visibility, p_viewer\)/)
    expect(sql).toContain("gm.member_id = p_viewer and gm.status = 'active'")
    expect(sql).toContain('revoke all on function public.notify__preview(text, uuid, uuid, boolean) from public, anon, authenticated;')
    expect(sql).toMatch(/linkTitle', case when p_is_excerpt_post/)
  })
  it('list stays a STABLE session RPC; the push claim stays VOLATILE; both carry preview', () => {
    const list = sql.slice(sql.indexOf('FUNCTION public.notifications_list'), sql.indexOf('FUNCTION public.push_dispatch_claim'))
    const claim = sql.slice(sql.indexOf('FUNCTION public.push_dispatch_claim'))
    expect(list).toMatch(/STABLE SECURITY DEFINER/)
    expect(claim).not.toMatch(/STABLE/)
    expect(list).toContain("'preview', public.notify__preview(g.target_kind, g.target_id, v_me,")
    expect(claim).toContain("'preview', public.notify__preview(n.target_kind, n.target_id, c.member_id,")
    expect(sql).not.toMatch(/grant execute on function public\.notify__preview/i)
  })
})
