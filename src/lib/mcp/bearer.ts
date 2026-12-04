/**
 * t451u: the token from an Authorization header. The auth scheme is case-insensitive (RFC 7235 §2.1, RFC 6750 §2.1),
 * so `bearer x` and `BEARER x` are the same as `Bearer x`; a client sending lowercase got a 401 and fell back to
 * asking for OAuth sign-in although its token was valid.
 */
export function bearerFrom(header: string | null | undefined): string | null {
  const m = /^bearer[ \t]+(\S+)[ \t]*$/i.exec(header ?? '')
  return m ? m[1]! : null
}
