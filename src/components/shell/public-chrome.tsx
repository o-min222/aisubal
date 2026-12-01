import Image from 'next/image'
import Link from 'next/link'
import type { Member } from '@/lib/supabase/types'
import { getT } from '@/i18n/server'
import { MemberShell, canUseMemberShell } from '@/components/shell/member-shell'

/**
 * A161: public pages (테스트, the type test, shared cards). A member gets the normal app shell with the side nav;
 * signed-out visitors (and members still onboarding) get the slim guest page: logo + content, as before.
 * The page passes its viewer, so a dev ?preview=guest still shows the guest page.
 */
export async function PublicChrome({ viewer, className, children }: { viewer: Member | null; className?: string; children: React.ReactNode }) {
  if (canUseMemberShell(viewer)) {
    return (
      <MemberShell member={viewer}>
        <div className={`pcard-main pcard-in-shell ${className ?? ''}`}>{children}</div>
      </MemberShell>
    )
  }
  const t = await getT()
  return (
    <div className="teaser-page pcard-page">
      <Link href="/" className="teaser-logo" aria-label={t('AI쓰발')}>
        <Image src="/images/logo-black.png" alt={t('AI쓰발')} width={120} height={36} priority className="logo-ink h-8 w-auto" />
      </Link>
      <main className={`pcard-main ${className ?? ''}`}>{children}</main>
    </div>
  )
}
