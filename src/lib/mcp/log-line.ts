import { bearerFrom } from './bearer'

/**
 * t451u: one line per request (no token, no body): which JSON-RPC methods, the status, whether an Authorization
 * header came with it, and the client. Runtime logs only keep requests that print, so without this a client stuck on
 * "needs authentication" left no trace of which request it was refused on.
 */
export function mcpLogLine(httpMethod: string, headers: Headers, rpc: string, status: number): string {
  const auth = headers.get('authorization')
  const authTag = !auth ? 'none' : bearerFrom(auth) ? 'bearer' : 'other'
  const ua = (headers.get('user-agent') ?? '-').replace(/[\r\n]/g, ' ').slice(0, 80)
  return `[mcp] ${httpMethod} rpc=${rpc || '-'} -> ${status} auth=${authTag} pv=${headers.get('mcp-protocol-version') ?? '-'} accept=${(headers.get('accept') ?? '-').slice(0, 60)} ua=${ua}`
}
export const rpcMethods = (body: unknown): string =>
  (Array.isArray(body) ? body : [body]).map((m) => (m && typeof m === 'object' && typeof (m as { method?: unknown }).method === 'string' ? String((m as { method?: unknown }).method) : 'response')).join('+').slice(0, 120)
