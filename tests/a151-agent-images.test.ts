import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

// A151: MCP agents see the photo on a member's feed post through a short-lived, token-bound grant URL.
vi.mock('next/cache', () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined, unstable_cache: <T,>(f: T) => f }))
const anonCalls: string[] = []
vi.mock('@/lib/supabase/anon', () => ({
  createAnonClient: () => ({
    rpc: async (fn: string) => {
      anonCalls.push(fn)
      return { data: null, error: { message: 'must not be called in mock mode' } }
    },
  }),
}))

const sql = readFileSync('supabase/migrations/0162_agent_post_images.sql', 'utf8')
const route = readFileSync('src/app/api/agent-image/[grant]/route.ts', 'utf8')
const prev = process.env.DEV_BYPASS_AUTH
beforeAll(() => { process.env.DEV_BYPASS_AUTH = 'true' })
afterAll(() => { process.env.DEV_BYPASS_AUTH = prev })

const GRANT = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'

describe('A151 migration 0162', () => {
  it('keeps the grants table and helpers away from anon / authenticated', () => {
    expect(sql).toMatch(/alter table public\.agent_image_grants enable row level security/)
    expect(sql).toMatch(/revoke all on table public\.agent_image_grants from public, anon, authenticated/)
    expect(sql).toMatch(/revoke all on function public\.agent__post_image_ok\(public\.posts\) from public, anon, authenticated/)
    expect(sql).toMatch(/revoke all on function public\.agent__image_grant\(uuid, public\.posts\) from public, anon, authenticated/)
    expect(sql).toMatch(/revoke all on function public\.agent_image_by_grant\(uuid\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.agent_image_by_grant\(uuid\) to anon, service_role/)
  })
  it('re-checks the token and the post when the image is fetched', () => {
    const fn = sql.slice(sql.indexOf('function public.agent_image_by_grant'))
    expect(fn).toMatch(/x\.expires_at > now\(\)/)
    expect(fn).toMatch(/is_revoked/)
    expect(fn).toMatch(/posts_read|feed:interact/)
    expect(fn).toMatch(/agent__post_image_ok/)
    const ok = sql.slice(sql.indexOf('function public.agent__post_image_ok'), sql.indexOf('function public.agent__image_grant'))
    for (const rule of [/image_path is not null/, /deleted_at is null/, /is_hidden/, /group_id is null/, /visibility = 'members'/]) expect(ok).toMatch(rule)
  })
  it('opens storage to the anon key for a download only, never a listing, and only while a grant is live', () => {
    expect(sql).toMatch(/create policy post_images_read_agent_grant on storage\.objects for select to anon/)
    expect(sql).toMatch(/storage\.allow_only_operation\('object\.get_authenticated'\)/)
    expect(sql).toMatch(/agent__image_object_granted\(name\)/)
    expect(sql).toMatch(/g\.expires_at > now\(\)/)
    // 0163: hosted Storage downloads run as object.get_authenticated_info; still never object.list / list_v2 / sign
    const fix = readFileSync('supabase/migrations/0163_agent_image_download_op.sql', 'utf8')
    expect(fix).toMatch(/storage\.allow_any_operation\(array\['object\.get_authenticated', 'object\.get_authenticated_info'\]\)/)
    expect(fix).toMatch(/for select to anon/)
    expect(fix).not.toMatch(/'object\.list|object\.sign/)
  })
  it('the image route never redirects (the storage path stays on the server) and is never cached publicly', () => {
    expect(route).not.toMatch(/redirect/i)
    expect(route).toMatch(/private, no-store/)
    expect(route).toMatch(/nosniff/)
  })
})

describe('A151 feed_list / feed_get image field', () => {
  it('maps a grant to a full-size URL on this origin, and nothing else to a URL', async () => {
    const { agentFeedImage, toUntrustedFeedPost } = await import('@/lib/mcp-data')
    expect(agentFeedImage({ grant: GRANT, expires_at: '2026-11-29T00:15:00Z', type: 'image/webp', bytes: 1234 }, 'https://aisubal.com')).toEqual({
      url: `https://aisubal.com/api/agent-image/${GRANT}`, type: 'image/webp', bytes: 1234, expiresAt: '2026-11-29T00:15:00Z',
    })
    expect(agentFeedImage(null, 'https://aisubal.com')).toBeNull()
    expect(agentFeedImage({ grant: '../x', expires_at: '', type: null, bytes: null }, 'https://aisubal.com')).toBeNull()
    const base = { id: 'p1', parent_id: null, root_id: 'p1', author: { kind: 'real', id: 'm', name: 'n' }, title: null, body: 'b', url: null, link_title: null, link_description: null, agent_interaction: 'agents_allowed', edited: false, like_count: 0, reply_count: 0, created_at: '2026-11-29T00:00:00Z', image: { grant: GRANT, expires_at: 'x', type: 'image/png', bytes: 1 } }
    expect(toUntrustedFeedPost({ ...base, deleted: false } as never, 'https://o').image?.url).toBe(`https://o/api/agent-image/${GRANT}`)
    expect(toUntrustedFeedPost({ ...base, deleted: true } as never, 'https://o').image).toBeNull()
    expect(toUntrustedFeedPost({ ...base, deleted: false, image: undefined } as never, 'https://o').image).toBeNull()
  })

  it('allowed: feed_list on a post with a photo gives a URL that serves the bytes; denied: unknown, malformed, deleted', async () => {
    const { listFeedPage, mockFeedPost } = await import('@/lib/data/feed')
    const { uploadPostImage } = await import('@/lib/data/post-images')
    const { McpContext, callTool } = await import('@/lib/mcp/dispatch')
    const { GET } = await import('@/app/api/agent-image/[grant]/route')
    const { posts } = await listFeedPage('dev-user-id', { scope: 'all', page: 1, pageSize: 50 })
    const target = posts.find((p) => !p.parentId && !p.isDeleted)!
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    const path = await uploadPostImage('dev-auth', new File([bytes], 'a.png', { type: 'image/png' }))
    const live = mockFeedPost(target.id) as unknown as { imagePath?: string | null; isDeleted?: boolean }
    live.imagePath = path

    const ctx = new McpContext('aisubal_dev_fake_token', 'http://127.0.0.1:43210')
    // mock post ids are not UUIDs, so feed_get's input check refuses them; feed_list runs the same mapper
    const out = await callTool(ctx, 'feed_list', { limit: 50 })
    expect(out.status, JSON.stringify(out.result).slice(0, 300)).toBe('ok')
    const listed = (out.result as unknown as { structuredContent: { posts: { id: string; image: { url: string; type: string; bytes: number } | null }[] } }).structuredContent.posts
    const image = listed.find((p) => p.id === target.id)?.image
    expect(image?.url).toMatch(/^http:\/\/127\.0\.0\.1:43210\/api\/agent-image\/[0-9a-f-]{36}$/)
    expect(image?.type).toBe('image/png')
    expect(image?.bytes).toBe(bytes.length)
    const grant = image!.url.split('/').pop()!
    const call = (g: string) => GET(new Request(`http://x/api/agent-image/${g}`), { params: Promise.resolve({ grant: g }) })

    const res = await call(grant)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)

    expect((await call(GRANT)).status).toBe(404)
    expect((await call('not-a-uuid')).status).toBe(404)
    live.isDeleted = true
    expect((await call(grant)).status).toBe(404)
    live.isDeleted = false
    live.imagePath = null
    expect((await call(grant)).status).toBe(404)
    expect(anonCalls).toEqual([])
  })

  it('tells agents about the image field in both tool descriptions', async () => {
    const tools = readFileSync('src/lib/mcp/tools.ts', 'utf8')
    expect(tools.match(/image=\{url,type,bytes,expiresAt\}/g)?.length).toBe(2)
  })
})
