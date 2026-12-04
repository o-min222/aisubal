import { NextResponse } from 'next/server'
import { CORS } from '@/lib/oauth/core'

/**
 * t451u: not an OpenID provider. OAuth clients probe this after RFC 8414; answer a plain JSON 404 (it redirected to
 * an HTML page before, which some clients report as an auth failure) so they use oauth-authorization-server.
 */
export function GET() {
  return NextResponse.json({ error: 'not_found', error_description: 'Not an OpenID provider; see /.well-known/oauth-authorization-server' }, { status: 404, headers: CORS })
}
export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}
