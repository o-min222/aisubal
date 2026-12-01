import { redirect } from 'next/navigation'
import { getUserState } from '@/lib/auth'
import { recordVisit } from '@/lib/data/badges'
import { memberNeedsPledge } from '@/lib/pledge-gate'
import { after } from 'next/server'
import { MemberShell } from '@/components/shell/member-shell'

/** The signed-in app: gates (onboarding, pledge, first mission), then the shared member shell. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const state = await getUserState()
  if (state.type === 'unauthenticated') redirect('/')
  if (state.type === 'waitlist') redirect('/waitlist')
  const member = state.member
  // Self-made profile (handle + name + avatar) is required before entering; Google data is never the public identity.
  if (!member.profile_completed_at) redirect('/onboarding')
  // Signup is complete only after the 입단 서약 (existing members sign once too).
  // The signed timestamp is already on the get_my_member row; no extra pledge_status RPC here.
  if (memberNeedsPledge(member)) redirect('/pledge')
  // E1 streak badge: one visit row per Seoul day. Do not block the shell on it.
  after(() => { void recordVisit().catch(() => undefined) })
  // A54: then one first question — the answer is their first post. Strict null: an unknown value never gates.
  if (member.first_mission_at === null) redirect('/welcome')
  return <MemberShell member={member}>{children}</MemberShell>
}
