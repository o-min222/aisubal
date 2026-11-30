import { msg } from '@/i18n/translate'

/**
 * A153: the one new-post form (components/feed/composer.tsx). Pure rules, shared by the composer and tests.
 * Chips under the field: 질문해요 is the only post type (is_question, A97: a switch, nothing typed for you);
 * the starters below only prefill a sentence (never a category). The image has one button, in the foot.
 */
export const FEED_PLACEHOLDER = msg('무슨 생각을 하고 있나요?')

type PostStarter = { id: 'tried' | 'chat'; label: string; prefill: string }
export const POST_STARTERS: PostStarter[] = [
  { id: 'tried', label: msg('이거 써봤어요'), prefill: msg('오늘 써 본 AI: ') },
  { id: 'chat', label: msg('잡담'), prefill: msg('그냥 잡담인데, ') },
]

/** a starter chip shows as on while the text still begins with its sentence */
export const starterActive = (body: string, starter: string) => body.startsWith(starter)

/** add a starter to what's typed: replaces another starter, never duplicates, keeps the member's own words */
export function applyStarter(body: string, starter: string, all: string[]): string {
  let rest = body
  for (const s of all) if (rest.startsWith(s)) { rest = rest.slice(s.length); break }
  return starter + rest.replace(/^\s+/, '')
}

// ---- the post image ----------------------------------------------------------------------
export const POST_IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
export const POST_IMAGE_MAX_BYTES = 4 * 1024 * 1024
/** client-side shrink target before upload (screenshots stay legible) */
export const POST_IMAGE_MAX_SIDE = 2000
const PATH = /^[0-9a-zA-Z-]{1,64}\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/  // the DB requires the real auth uid folder
export function isPostImagePath(p: unknown, authId?: string): p is string {
  return typeof p === 'string' && PATH.test(p) && (!authId || p.startsWith(`${authId}/`))
}
export const postImageSrc = (postId: string) => `/api/post-image/${encodeURIComponent(postId)}`
