import { msg } from '@/i18n/translate'
import { maskPii } from '@/lib/pii'
import { postImageSrc } from '@/lib/quick-post-rules'
import { internalRef } from '@/lib/internal-links'

/**
 * A154: a notification shows who did what plus a short piece of the content, never a raw link
 * (Colin: "링크보다는 미리보기나 텍스트 내용"). The stored excerpt stays as written; every surface that shows it
 * (in-app list, web push, the agent heartbeat) runs it through notificationSnippet. The target still opens on tap.
 */
export type NotifyPreview = {
  postId?: string
  /** the post's own photo, served by /api/post-image/<postId> (which re-checks access) */
  hasImage?: boolean
  /** https og:image of the shared link */
  linkImage?: string
  /** only when the excerpt is that post's own text: what to show when the text is nothing but a link */
  linkTitle?: string
  linkSite?: string
}

/** Android lock-screen body length: one short line. Counted in Unicode code points. */
export const PREVIEW_MAX = 90

/**
 * A131: turn member-written text into a lock-screen snippet. Collapse whitespace, strip
 * light markdown/HTML, mask PII. The anonymous board never reaches here with an author name
 * (pushPayload uses "누군가"); this only sanitizes the body.
 */
export function previewSnippet(raw: string | null | undefined, max = PREVIEW_MAX): string {
  if (!raw) return ''
  let s = String(raw)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[>*]\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  s = maskPii(s)
  const chars = [...s]
  if (chars.length <= max) return s
  return `${chars.slice(0, max - 1).join('').trimEnd()}…`
}

/** in-app rows have room for two short lines; the push body is PREVIEW_MAX */
export const NOTIFY_SNIPPET_MAX = 110

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi
const LINK_ONLY = msg('{site} 링크')

const hostOf = (url: string) => {
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Markdown links keep their text; bare URLs go. Returns the text and the first URL that was removed. */
export function stripLinks(raw: string | null | undefined): { text: string; firstUrl: string | null } {
  if (!raw) return { text: '', firstUrl: null }
  let firstUrl: string | null = null
  const text = String(raw)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t: string, u: string) => {
      firstUrl ??= u
      return t
    })
    .replace(URL_RE, (u) => {
      firstUrl ??= u
      return ' '
    })
  return { text, firstUrl }
}

type Tr = (s: string, vars?: Record<string, string | number>) => string

/**
 * The visible preview line: the content without links (PII-masked, one line, trimmed). A post that was only a
 * link shows the link's title, else "youtu.be 링크". Empty when there is no content to preview.
 */
export function notificationSnippet(excerpt: string | null | undefined, preview: NotifyPreview | null | undefined, t: Tr, max = NOTIFY_SNIPPET_MAX): string {
  const { text, firstUrl } = stripLinks(excerpt)
  const body = previewSnippet(text, max)
  if (body) return body
  if (!firstUrl) return ''
  const title = previewSnippet(stripLinks(preview?.linkTitle).text, max)
  if (title) return title
  // fb054e6f: one of our own pages reads as "AI쓰발 링크", not our hostname
  const site = (internalRef(firstUrl) ? 'AI쓰발' : preview?.linkSite || hostOf(firstUrl)).trim()
  return site ? t(LINK_ONLY, { site: previewSnippet(site, 40) }) : ''
}

/** A thumbnail for the row: the post's photo first, else the link's preview image. */
export function notificationThumb(preview: NotifyPreview | null | undefined): string | null {
  if (!preview) return null
  if (preview.hasImage && preview.postId) return postImageSrc(preview.postId)
  if (preview.linkImage && /^https:\/\//.test(preview.linkImage)) return preview.linkImage
  return null
}
