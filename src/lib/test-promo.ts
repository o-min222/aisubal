/**
 * t444u: when the AI 유형 검사 entry popup may open. Members without a type on /feed, signed-out visitors on the plain
 * landing (/ with no ?next= share link or ?error; /i/{code} invites keep their own screen); never twice in a session,
 * never while snoozed (일주일간 보지 않기: this browser, plus the member's server-side snooze) and never over another modal.
 */
export const TEST_PROMO_SNOOZE_DAYS = 7
export const TEST_PROMO_SNOOZE_KEY = 'aisubal_test_promo_until'
export const TEST_PROMO_SESSION_KEY = 'aisubal_test_promo_shown'
export const TEST_PROMO_PATHS = { member: ['/feed'], guest: ['/'] } as const

export type PromoAudience = keyof typeof TEST_PROMO_PATHS
export type PromoCheck = {
  audience: PromoAudience
  pathname: string
  search: string
  hasResult: boolean
  hasLocalQuiz: boolean
  shownThisSession: boolean
  snoozedUntil: (string | number | null)[]
  now: number
  modalOpen: boolean
}

const until = (v: string | number | null): number => (v == null ? 0 : typeof v === 'number' ? v : Date.parse(v) || 0)
export const snoozeExpiry = (now: number, days = TEST_PROMO_SNOOZE_DAYS) => now + days * 86_400_000

export function shouldShowTestPromo(c: PromoCheck): boolean {
  if (c.hasResult || c.hasLocalQuiz || c.shownThisSession || c.modalOpen) return false
  if (!(TEST_PROMO_PATHS[c.audience] as readonly string[]).includes(c.pathname)) return false
  if (c.audience === 'guest') {
    const q = new URLSearchParams(c.search)
    if (q.has('next') || q.has('error')) return false
  }
  return c.snoozedUntil.every((v) => until(v) <= c.now)
}

/** an open dialog elsewhere (share sheet, lightbox, pledge record, vaul drawer, invite QR …) */
export const OPEN_MODAL_SELECTOR = '[role="dialog"][aria-modal="true"]:not([data-test-promo]), [role="dialog"][data-state="open"], [data-vaul-drawer][data-state="open"], .fb-sheet'
