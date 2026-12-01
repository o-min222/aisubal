import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { isActive } from '@/components/shell/nav-items'
import { canUseMemberShell } from '@/components/shell/member-shell'
import type { Member } from '@/lib/supabase/types'

const read = (p: string) => readFileSync(p, 'utf8')

describe('A161 public pages get the member shell for members, the guest page for everyone else', () => {
  it('테스트, the type test and shared cards render through PublicChrome with their viewer', () => {
    for (const p of ['src/app/tests/page.tsx', 'src/app/card/test/page.tsx', 'src/app/card/[key]/page.tsx']) {
      const s = read(p)
      expect(s, p).toMatch(/<PublicChrome viewer=\{viewer\}/)
      expect(s, p).not.toMatch(/teaser-logo/)
    }
    expect(read('src/app/(app)/layout.tsx')).toMatch(/<MemberShell member=\{member\}>/)
  })
  it('only a member past the (app) gates gets the shell', () => {
    const ok = { profile_completed_at: '2026-01-01', pledge_signed_at: '2026-01-01', first_mission_at: '2026-01-01' } as unknown as Member
    expect(canUseMemberShell(ok)).toBe(true)
    expect(canUseMemberShell(null)).toBe(false)
    expect(canUseMemberShell({ ...ok, profile_completed_at: null } as unknown as Member)).toBe(false)
    expect(canUseMemberShell({ ...ok, pledge_signed_at: null } as unknown as Member)).toBe(false)
    expect(canUseMemberShell({ ...ok, first_mission_at: null } as unknown as Member)).toBe(false)
  })
  it('테스트 is the active side-nav item on /tests, /card/test and a card', () => {
    expect(isActive('/tests', '/tests')).toBe(true)
    expect(isActive('/card/test', '/tests')).toBe(true)
    expect(isActive('/card/abc123', '/tests')).toBe(true)
    expect(isActive('/me/card', '/tests')).toBe(false)
  })
})
