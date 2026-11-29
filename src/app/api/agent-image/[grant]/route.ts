import { NextResponse } from 'next/server'
import { agentImageByGrant, isGrantId } from '@/lib/data/agent-images'

/**
 * A151: a member post's photo for an MCP agent, by the short-lived grant feed_list / feed_get returned.
 * No session and no token here: the grant is the capability, re-checked on every fetch (lib/data/agent-images).
 * Anything that doesn't pass is a plain 404, so the route says nothing about which posts or grants exist.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ grant: string }> }) {
  const { grant } = await params
  const notFound = () => new NextResponse(null, { status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
  if (!isGrantId(grant)) return notFound()
  const hit = await agentImageByGrant(grant).catch(() => null)
  if (!hit) return notFound()
  return new NextResponse(new Uint8Array(hit.bytes), {
    headers: {
      'content-type': hit.type,
      'content-length': String(hit.bytes.length),
      // the grant expires; a shared cache must never keep it
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
      'referrer-policy': 'no-referrer',
      'content-disposition': 'inline',
    },
  })
}
