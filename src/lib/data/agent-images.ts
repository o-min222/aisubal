import { isMock } from './client'
import { mockPostImage } from './post-images'
import { createAnonClient } from '@/lib/supabase/anon'

/**
 * A151: the photo on a member's feed post, for an MCP agent. feed_list / feed_get hand out a grant (a random
 * uuid, ~15 min, bound to the agent token and the post — migration 0162); GET /api/agent-image/<grant> lands here.
 * agent_image_by_grant() re-checks the grant, the token and the post at fetch time, and the storage read policy
 * only opens an object while such a grant is live, so the bucket stays private and the path never leaves the server.
 */
const BUCKET = 'post-images'
const TTL_MS = 15 * 60_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isGrantId = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v)

type Hit = { type: string; bytes: Buffer }

// ---- local dev (mock data): the same contract in memory --------------------------------------
type MockGrant = { postId: string; path: string; expiresAt: number; token: string | null }
const g = globalThis as unknown as { __aisubalAgentGrants?: Map<string, MockGrant> }
const grants = () => (g.__aisubalAgentGrants ??= new Map())

const mimeOf = (path: string) => ({ jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' } as Record<string, string>)[path.split('.').pop()?.toLowerCase() ?? ''] ?? null

export function mockAgentImageGrant(post: { id: string; imagePath?: string | null; isDeleted?: boolean }, token: string | null) {
  if (!post.imagePath || post.isDeleted) return null
  const now = Date.now()
  for (const [id, x] of grants()) if (x.postId === post.id && x.token === token && x.expiresAt - now > 5 * 60_000) return mockGrantJson(id, x)
  const id = crypto.randomUUID()
  const x = { postId: post.id, path: post.imagePath, expiresAt: now + TTL_MS, token }
  grants().set(id, x)
  return mockGrantJson(id, x)
}
const mockGrantJson = (id: string, x: MockGrant) => ({ grant: id, expires_at: new Date(x.expiresAt).toISOString(), type: mimeOf(x.path), bytes: mockPostImage(x.path)?.bytes.length ?? null })

export async function agentImageByGrant(grant: string): Promise<Hit | null> {
  if (!isGrantId(grant)) return null
  if (isMock()) {
    const x = grants().get(grant)
    if (!x || x.expiresAt <= Date.now()) return null
    // like the RPC: the post must still be there, with this same photo
    const { mockFeedPost } = await import('./feed')
    const p = mockFeedPost(x.postId) as unknown as { imagePath?: string | null; isDeleted?: boolean } | undefined
    if (!p || p.isDeleted || p.imagePath !== x.path) return null
    return mockPostImage(x.path)
  }
  const sb = createAnonClient()
  const { data, error } = await sb.rpc('agent_image_by_grant', { p_grant: grant })
  const d = data as { path?: string; type?: string | null } | null
  if (error || !d?.path) return null
  const { data: blob, error: dlErr } = await sb.storage.from(BUCKET).download(d.path)
  if (dlErr || !blob) return null
  return { type: d.type || blob.type || 'application/octet-stream', bytes: Buffer.from(await blob.arrayBuffer()) }
}
