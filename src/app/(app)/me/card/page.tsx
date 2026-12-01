import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUserState } from '@/lib/auth'
import { claimWaitlistQuiz, getMyCard } from '@/lib/data/cards'
import { getMyAiList } from '@/lib/data/profile-stack'
import { SubPageHeader } from '@/components/shell/sub-nav-layout'
import { msg } from '@/i18n/translate'
import { getT } from '@/i18n/server'
import { CardOwner } from './card-owner'

export async function generateMetadata() {
  const t = await getT()
  return { title: t('내 프로필 카드 · AI쓰발') }
}

/** A155: my shareable card — preview, public link on/off, what shows, share, and the archetype test */
export default async function MyCardPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const state = await getUserState()
  if (state.type !== 'member') redirect('/')
  let card = await getMyCard(state.member.id).catch(() => null)
  // A156: no result yet → a survey taken before joining (same email on the waitlist) fills it
  if (card && !card.archetype) card = (await claimWaitlistQuiz(state.member.id).catch(() => null)) ?? card
  const t = await getT()
  const aiList = card?.diagnosis ? await getMyAiList(state.member.id).catch(() => []) : []
  if (!card) {
    return (
      <>
        <SubPageHeader title={msg('내 프로필 카드')} />
        <div className="card p-8 text-center">{t('카드를 불러오지 못했어요.')} <Link href="/me/card" className="text-link">{t('다시 시도')}</Link></div>
      </>
    )
  }
  return (
    <>
      <SubPageHeader title={msg('내 프로필 카드')} description={msg('쓰는 AI와 제품 조직 유형을 담은 카드를 만들어 공유해요.')} />
      <CardOwner key={`${card.archetype?.updatedAt ?? 'none'}:${card.diagnosis?.createdAt ?? ''}`} initial={card} aiList={aiList} saved={(await searchParams).saved === '1'} />
    </>
  )
}
