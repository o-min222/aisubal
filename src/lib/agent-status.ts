/** t463u: how 내 에이전트 reads an agent's connection state (pure; shared by the list and tests). */
const HOUR = 60 * 60 * 1000
/** t463u: a prepared replacement secret only works for 24 hours (0177 api__find_token) */
export const PENDING_TTL_MS = 24 * HOUR
/** t463u: a connected agent with no tool call for this long gets the stale label */
export const STALE_MS = 48 * HOUR

/** t463u: connected but quiet: no tool call (or none since connecting) for 48 hours */
export function agentStale(t: { firstUsedAt?: string | null; lastUsedAt?: string | null; lastToolAt?: string | null }, now = Date.now()): boolean {
  if (!t.firstUsedAt && !t.lastUsedAt) return false
  const last = t.lastToolAt ?? t.firstUsedAt ?? t.lastUsedAt
  return Boolean(last) && now - Date.parse(last as string) > STALE_MS
}

/** t463u: the OAuth warning is for a dead sign-in (no live refresh token), not for the hourly access expiry */
export function oauthSignInEnded(t: { oauth?: boolean; refreshAlive?: boolean | null }): boolean {
  return Boolean(t.oauth) && t.refreshAlive === false
}

/** a prepared replacement secret past its 24 hours no longer works (0177) */
export function pendingExpired(pendingAt: string | null | undefined, now = Date.now()): boolean {
  return Boolean(pendingAt) && now - Date.parse(pendingAt as string) > PENDING_TTL_MS
}

export type OAuthSeen = { id: string; name: string; connected: boolean; pledged: boolean }
export type ListedToken = { id: string; name: string; agentName?: string | null; oauth?: boolean; createdAt: string; rotatedAt?: string | null; lastUsedAt?: string | null; pledgeSignedAt?: string | null }

/**
 * t463u: the agent this sign-in made or re-attached. `before` is 내 에이전트 when the guide opened (id → was OAuth):
 * a new OAuth row, or a token row that became OAuth (the consent bound it). Hourly OAuth refreshes don't count.
 */
export function oauthAgentSince(list: ListedToken[], before: Map<string, boolean>, since: number): OAuthSeen | null {
  const fresh = list
    .filter((t) => t.oauth && (!before.has(t.id) || before.get(t.id) === false))
    .sort((a, b) => Date.parse(b.rotatedAt ?? b.createdAt) - Date.parse(a.rotatedAt ?? a.createdAt))[0]
  if (!fresh) return null
  const t0 = since - 5000
  return { id: fresh.id, name: fresh.agentName || fresh.name, connected: Boolean(fresh.lastUsedAt && Date.parse(fresh.lastUsedAt) >= t0), pledged: Boolean(fresh.pledgeSignedAt) }
}
