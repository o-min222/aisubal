import { createHmac, timingSafeEqual } from 'node:crypto'
import { PROGRESS_MAX_SKEW_S } from '@/lib/feedback'

// t446u: server-only. lib/feedback is shared with client components (FEEDBACK_THANKS, reject templates), and
// node:crypto there put the crypto-browserify polyfill (~157 KB gzip, plus an eval the CSP blocks) into every
// page for members with 화면 피드백.

/** hex HMAC-SHA256 of `${timestamp}.${rawBody}` */
export function progressSignature(secret: string, timestamp: string, rawBody: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')
}

/** X-Feedback-Timestamp (unix seconds) within 5 minutes, X-Feedback-Signature `sha256=<hex>` matching. */
export function verifyProgressSignature(
  secret: string | undefined,
  timestamp: string | null,
  signature: string | null,
  rawBody: string,
  nowS: number
): boolean {
  if (!secret || !timestamp || !signature || !/^\d{9,11}$/.test(timestamp)) return false
  if (Math.abs(nowS - Number(timestamp)) > PROGRESS_MAX_SKEW_S) return false
  const got = signature.startsWith('sha256=') ? signature.slice(7) : signature
  if (!/^[0-9a-f]{64}$/i.test(got)) return false
  const want = progressSignature(secret, timestamp, rawBody)
  return timingSafeEqual(Buffer.from(want, 'hex'), Buffer.from(got.toLowerCase(), 'hex'))
}
