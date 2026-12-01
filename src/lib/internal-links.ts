/**
 * fb054e6f: a member pasted an 아고라 link mid-sentence ("… 🔍 https://aisubal.vercel.app/agora/<id> 제 AI가 쓴 글입니다").
 * A59's stripPreviewedUrls keeps a URL that sits inside a sentence, and the stored card for our own page was the
 * signed-out teaser, so the raw link showed in the feed. Our own links never read as text: they are dropped from the
 * body wherever they sit, and the post shows one compact in-app card instead (InternalLinkCard). External links
 * keep the A59 rule. Pure.
 */
const OWN_HOSTS = new Set(['aisubal.vercel.app', 'www.aisubal.vercel.app'])

export type InternalRef =
  | { kind: 'agora'; id: string; path: string }
  | { kind: 'post'; id: string; path: string }
  | { kind: 'page'; path: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi
const MD_LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g
const TRAIL = /[)\].,!?'"」』>…~]+$/u

function ownHost(host: string): boolean {
  const h = host.toLowerCase()
  if (OWN_HOSTS.has(h)) return true
  const app = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_APP_URL : undefined
  if (app) {
    try {
      return new URL(app).host.toLowerCase() === h
    } catch {
      return false
    }
  }
  return false
}

/** The in-app reference for one of our own URLs, else null (external, or not a URL). */
export function internalRef(raw: string | null | undefined): InternalRef | null {
  if (!raw) return null
  let u: URL
  try {
    u = new URL(String(raw).trim().replace(TRAIL, ''))
  } catch {
    return null
  }
  if (!/^https?:$/.test(u.protocol) || !ownHost(u.host)) return null
  const path = `${u.pathname.replace(/\/+$/, '') || '/'}${u.search}${u.hash}`
  const [, top, id] = u.pathname.split('/')
  if (top === 'agora' && id && UUID.test(id)) return { kind: 'agora', id: id.toLowerCase(), path: `/agora/${id.toLowerCase()}` }
  if ((top === 'posts' || top === 'feed') && id && UUID.test(id)) return { kind: 'post', id: id.toLowerCase(), path: `/posts/${id.toLowerCase()}` }
  return { kind: 'page', path }
}

export const isInternalUrl = (raw: string | null | undefined) => internalRef(raw) !== null

/**
 * Drop our own URLs from member text, wherever they sit (a markdown link keeps its label). Returns the cleaned
 * text and the references found, first first, deduped by path. Whitespace left by a removed link is tidied so a
 * sentence still reads ("글 🔍 https://… 제 AI가" → "글 🔍 제 AI가").
 */
export function stripInternalUrls(text: string | null | undefined): { text: string; refs: InternalRef[] } {
  if (!text) return { text: '', refs: [] }
  const refs: InternalRef[] = []
  const seen = new Set<string>()
  const keep = (r: InternalRef) => {
    if (!seen.has(r.path)) {
      seen.add(r.path)
      refs.push(r)
    }
  }
  let changed = false
  const out = String(text)
    .replace(MD_LINK, (m, label: string, url: string) => {
      const r = internalRef(url)
      if (!r) return m
      keep(r)
      changed = true
      return label
    })
    .replace(URL_RE, (m) => {
      const r = internalRef(m)
      if (!r) return m
      keep(r)
      changed = true
      // keep closing punctuation that was not part of the link
      const tail = m.match(TRAIL)?.[0] ?? ''
      return `\u0000${tail}`
    })
  if (!changed) return { text: String(text), refs }
  const tidy = out
    .split('\n')
    .map((l) =>
      l.includes('\u0000')
        ? l
            .replace(/[ \t]*\u0000[ \t]*/g, ' ')
            .replace(/[(\[]\s*[)\]]/g, '')
            .replace(/ +([.,!?)\]」』])/g, '$1')
            .replace(/ {2,}/g, ' ')
            .trim()
        : l
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .trimEnd()
  return { text: tidy, refs }
}
