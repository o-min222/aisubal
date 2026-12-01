import { NextRequest, NextResponse } from 'next/server'
import { getMember } from '@/lib/auth'
import { internalRef } from '@/lib/internal-links'
import { getInternalPreview } from '@/lib/data/internal-preview'
import { SITE_ORIGIN } from '@/lib/invite-share'

/** fb054e6f: the compact card for one of our own links in a post. Members only; each read goes through the viewer's RLS. */
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get('path') || ''
  const ref = path.startsWith('/') && !path.startsWith('//') ? internalRef(`${SITE_ORIGIN}${path}`) : null
  if (!ref) return NextResponse.json({ error: 'bad path' }, { status: 400 })
  const member = await getMember()
  if (!member) return NextResponse.json({ preview: null }, { status: 401 })
  const preview = await getInternalPreview(ref, member.id)
  return NextResponse.json({ preview }, { headers: { 'Cache-Control': 'private, max-age=60' } })
}
