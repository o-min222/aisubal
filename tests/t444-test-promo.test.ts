import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { shouldShowTestPromo, snoozeExpiry, TEST_PROMO_SNOOZE_DAYS, type PromoCheck } from '@/lib/test-promo'
import { agentCard } from '@/lib/card-agent'

const NOW = Date.parse('2026-12-01T12:00:00Z')
const base: PromoCheck = { audience: 'member', pathname: '/feed', search: '', hasResult: false, hasLocalQuiz: false, shownThisSession: false, snoozedUntil: [null, null], now: NOW, modalOpen: false }
const show = (p: Partial<PromoCheck>) => shouldShowTestPromo({ ...base, ...p })

describe('t444u entry popup gating', () => {
  it('members without a type see it on /feed only', () => {
    expect(show({})).toBe(true)
    for (const pathname of ['/card/test', '/card/dev', '/tests', '/onboarding', '/auth/callback', '/admin', '/me/card', '/settings', '/'])
      expect(show({ pathname })).toBe(false)
    expect(show({ hasResult: true })).toBe(false)
  })
  it('guests: the plain landing only, not share-link sign-ins or errors', () => {
    expect(show({ audience: 'guest', pathname: '/' })).toBe(true)
    expect(show({ audience: 'guest', pathname: '/', search: '?next=/posts/1' })).toBe(false)
    expect(show({ audience: 'guest', pathname: '/', search: '?error=1' })).toBe(false)
    expect(show({ audience: 'guest', pathname: '/i/abc' })).toBe(false)
    expect(show({ audience: 'guest', pathname: '/feed' })).toBe(false)
  })
  it('once a session, never over another modal, not when a pre-join quiz is waiting', () => {
    expect(show({ shownThisSession: true })).toBe(false)
    expect(show({ modalOpen: true })).toBe(false)
    expect(show({ hasLocalQuiz: true })).toBe(false)
  })
  it('일주일간 보지 않기: 7 days, from this browser or the server', () => {
    const until = snoozeExpiry(NOW)
    expect(until - NOW).toBe(TEST_PROMO_SNOOZE_DAYS * 86_400_000)
    expect(show({ snoozedUntil: [null, until] })).toBe(false)
    expect(show({ snoozedUntil: [new Date(until).toISOString(), null] })).toBe(false)
    expect(show({ snoozedUntil: [null, until], now: until + 1 })).toBe(true)
    expect(show({ snoozedUntil: ['2026-11-20T00:00:00Z', null] })).toBe(true)
  })
})

describe('t444u popup component and mounts', () => {
  const src = readFileSync('src/components/card/test-promo.tsx', 'utf8')
  it('is an accessible dialog with the hook, 검사하기 → /card/test, snooze and close', () => {
    expect(src).toContain('role="dialog"')
    expect(src).toContain('aria-modal="true"')
    expect(src).toContain('aria-labelledby={titleId}')
    expect(src).toContain("e.key === 'Escape'")
    expect(src).toContain("e.key !== 'Tab'")
    expect(src).toContain('나는 어떤 빌더일까?')
    expect(src).toContain('href="/card/test"')
    expect(src).toContain('일주일간 보지 않기')
    expect(src).toContain('ARCHETYPES.map')
    expect(src).toContain("fetch('/api/card/promo'")
  })
  it('members get it from the shell (no result only); guests on the landing without an invite', () => {
    const shell = readFileSync('src/components/shell/member-shell.tsx', 'utf8')
    expect(shell).toContain('<TestPromo audience="member"')
    expect(shell).toMatch(/state\.hasResult && !devForce\) return null/)
    const landing = readFileSync('src/components/landing/signed-out-landing.tsx', 'utf8')
    expect(landing).toContain('{!invite && !error ? <TestPromo audience="guest" /> : null}')
  })
  it('0176: one column + two member RPCs, not callable by anon', () => {
    const sql = readFileSync('supabase/migrations/0176_card_promo_snooze.sql', 'utf8')
    expect(sql).toContain('add column if not exists promo_snoozed_until timestamptz')
    expect(sql).toContain('public.app__me()')
    expect(sql).toMatch(/revoke all on function public\.card_promo_state\(\) from public, anon/)
    expect(sql).toMatch(/revoke all on function public\.card_promo_snooze\(int\) from public, anon/)
    expect(sql).toMatch(/least\(greatest\(coalesce\(p_days, 7\), 1\), 30\)/)
  })
})

describe('t444u agent hint', () => {
  const raw = (archetype: unknown) => ({ memberId: 'm', key: 'k', handle: 'k', name: 'N', avatarUrl: null, archetype, stack: [], chemistry: [], settings: { isPublic: false, agentTest: false, showEvidence: false }, referrals: 0, channels: [], diagnosis: null, agents: [], request: null })
  it('profile_card_get suggests the test when there is no type', () => {
    const out = agentCard(raw(null), 'https://x.test') as { suggestion?: { reason: string; testUrl: string } }
    expect(out.suggestion?.reason).toBe('no_result_yet')
    expect(out.suggestion?.testUrl).toBe('https://x.test/card/test')
  })
  it('source wires the suggestion only without a type', () => {
    expect(readFileSync('src/lib/card-agent.ts', 'utf8')).toContain('...(a ? {} : { suggestion: NO_RESULT_SUGGESTION(origin) })')
  })
})
