import { Suspense } from 'react'
import { canGiveFeedback } from '@/lib/auth'
import { FeedbackModeGate } from '@/components/feedback/feedback-mode-gate'
import { getRailData } from '@/lib/data/shell'
import { getMemberCard } from '@/lib/data/member-card'
import type { Member } from '@/lib/supabase/types'
import { TopBar } from '@/components/shell/top-bar'
import { SideNav } from '@/components/shell/side-nav'
import { ProfileCard } from '@/components/shell/profile-card'
import { RightRail, RailSkeleton } from '@/components/shell/right-rail'
import { MyGroupsNav } from '@/components/shell/my-groups-nav'
import { listMyGroups } from '@/lib/data/groups'
import { BottomTabs, ComposeFab } from '@/components/shell/bottom-tabs'
import { PullToRefresh } from '@/components/shell/pull-to-refresh'
import { JustPosted } from '@/components/timeline/just-posted'
import type { ShellMember } from '@/components/shell/nav-items'
import { SeenPing } from '@/components/shell/seen-ping'
import { OpeningTracker } from '@/components/shell/daily-quote'
import { SessionKeepalive } from '@/components/shell/session-keepalive'
import { PendingQuizClaim } from '@/components/card/pending-quiz-claim'
import { TestPromo } from '@/components/card/test-promo'
import { getCardPromoState } from '@/lib/data/cards'
import { cookies } from 'next/headers'
import { memberNeedsPledge } from '@/lib/pledge-gate'
import { getT } from '@/i18n/server'

async function ProfileCardLoader({ member, me }: { member: Member; me: ShellMember }) {
  const card = await getMemberCard(member, member.id).catch(() => null)
  return <ProfileCard me={me} card={card} />
}

async function MyGroupsLoader({ memberId }: { memberId: string }) {
  const groups = await listMyGroups(memberId).catch(() => [])
  return <MyGroupsNav groups={groups.map((g) => ({ slug: g.slug, name: g.name, emoji: g.emoji, role: g.myRole }))} />
}

/** t444u: the AI 유형 검사 popup for members without a type (dev: cookie dev_promo=1 shows it for the mock member) */
async function TestPromoLoader({ memberId }: { memberId: string }) {
  const state = await getCardPromoState(memberId).catch(() => null)
  if (!state) return null
  const devForce = process.env.NODE_ENV !== 'production' && (await cookies()).get('dev_promo')?.value === '1'
  if (state.hasResult && !devForce) return null
  return <TestPromo audience="member" snoozedUntil={state.snoozedUntil} />
}

async function RailLoader({ member }: { member: Member }) {
  const data = await getRailData(member)
  return <RightRail data={data} />
}

/** the (app) layout's gates, as one check: a member who would get the shell there (profile, pledge, first mission done) */
export const canUseMemberShell = (m: Member | null): m is Member =>
  Boolean(m && m.profile_completed_at && !memberNeedsPledge(m) && m.first_mission_at !== null)

/**
 * LinkedIn-style signed-in shell. The left panel and right rail persist across navigations (layouts don't
 * re-render), only the center column swaps. Used by the (app) layout and by public pages a member opens
 * from the side nav (테스트, cards: PublicChrome).
 */
export async function MemberShell({ member, children }: { member: Member; children: React.ReactNode }) {
  const st = await getT()
  // Only public-safe fields cross into client components (no email).
  const me: ShellMember = {
    id: member.id,
    displayName: member.display_name,
    avatarUrl: member.avatar_url,
    nickname: member.nickname,
    bio: member.bio,
    isAdmin: Boolean(member.is_admin),
    feedbackAllowed: canGiveFeedback(member),
  }

  const shell = (
    <div className="app-root">
      <TopBar me={me} />
      <PullToRefresh />
      <SeenPing />
      <OpeningTracker />
      <SessionKeepalive />
      <PendingQuizClaim />
      <Suspense fallback={null}>
        <TestPromoLoader memberId={member.id} />
      </Suspense>
      <div className="app-grid">
        <aside className="app-left">
          <div className="app-sticky">
            <Suspense fallback={<ProfileCard me={me} card={null} />}>
              <ProfileCardLoader member={member} me={me} />
            </Suspense>
            <SideNav isAdmin={me.isAdmin} />
            <Suspense fallback={null}>
              <MyGroupsLoader memberId={member.id} />
            </Suspense>
          </div>
        </aside>
        <main className="app-center" id="main">
          {children}
          <Suspense fallback={null}>
            <JustPosted />
          </Suspense>
        </main>
        <aside className="app-right" aria-label={st('추천')}>
          <div className="app-sticky">
            <Suspense fallback={<RailSkeleton />}>
              <RailLoader member={member} />
            </Suspense>
          </div>
        </aside>
      </div>
      <ComposeFab />
      <BottomTabs />
    </div>
  )
  return me.feedbackAllowed ? <FeedbackModeGate>{shell}</FeedbackModeGate> : shell
}
