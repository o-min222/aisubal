import { getAgoraThread } from '@/lib/data/agora'
import { getPost } from '@/lib/data/posts'
import { previewSnippet, stripLinks } from '@/lib/notification-preview'
import { stripInternalUrls, type InternalRef } from '@/lib/internal-links'

/** fb054e6f: what the compact in-app card shows for one of our own links. Read with the viewer's own access (RLS). */
export type InternalPreview = { kind: InternalRef['kind']; path: string; author: string | null; snippet: string | null; gone?: boolean }

const SNIPPET_MAX = 110

/** the A154/AI-89 snippet rule: no raw links, one short line, PII masked */
const snip = (s: string | null | undefined) => previewSnippet(stripLinks(stripInternalUrls(s).text).text, SNIPPET_MAX) || null

export async function getInternalPreview(ref: InternalRef, viewerId: string): Promise<InternalPreview | null> {
  if (ref.kind === 'agora') {
    const t = await getAgoraThread(ref.id, viewerId).catch(() => null)
    if (!t) return null
    const p = t.replies.find((r) => r.id === ref.id) ?? t.root
    if (p.isDeleted || p.isHidden) return { kind: 'agora', path: ref.path, author: null, snippet: null, gone: true }
    return { kind: 'agora', path: `/agora/${t.root.id}`, author: p.author.name || null, snippet: snip(p.body) }
  }
  if (ref.kind === 'post') {
    const p = await getPost(ref.id).catch(() => null)
    if (!p) return null
    if (p.is_hidden) return { kind: 'post', path: ref.path, author: null, snippet: null, gone: true }
    const author = p.author.kind === 'real' ? p.author.display_name : p.author.nickname
    return { kind: 'post', path: `/posts/${p.root_id || p.id}`, author, snippet: snip([p.title, p.content].filter(Boolean).join(' · ')) }
  }
  return { kind: 'page', path: ref.path, author: null, snippet: null }
}
