import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { getMember } from '@/lib/auth'
import { getMyCard, getPublicCard } from '@/lib/data/cards'
import { CARD_KEY_RE, cardChannel } from '@/lib/archetypes'
import { clientQuestions } from '@/lib/archetype-quiz'
import { getMyAiList } from '@/lib/data/profile-stack'
import { SITE_ORIGIN } from '@/lib/invite-share'
import { OG_DEFAULT } from '@/lib/og'
import { getT } from '@/i18n/server'
import { ArchetypeTest, type TestSharer } from '@/components/card/archetype-test'

type Props = { searchParams: Promise<{ from?: string; ch?: string; preview?: string }> }

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT()
  const title = t('나는 제품 조직에서 어떤 사람일까?')
  const description = t('Boris Cherny가 말한 제품 조직의 5가지 원형 기반')
  return { title, description, openGraph: { title, description, url: `${SITE_ORIGIN}/card/test`, siteName: 'AI쓰발', type: 'website', images: [OG_DEFAULT] }, twitter: { card: 'summary_large_image', title, description, images: [OG_DEFAULT.url] } }
}

/**
 * A155/A156: the archetype survey, open to everyone. ?from={card key}&ch={channel} credits the card (and share
 * channel) that sent them. Questions go to the browser as text with letter options; the type behind a letter
 * stays on the server (archetype-quiz.ts), and only members get a result.
 */
export default async function CardTestPage({ searchParams }: Props) {
  const { from, ch, preview } = await searchParams
  const guest = process.env.NODE_ENV !== 'production' && preview === 'guest'
  const viewer = guest ? null : await getMember().catch(() => null)
  const t = await getT()
  const card = from && CARD_KEY_RE.test(from) ? await getPublicCard(from).catch(() => null) : null
  const sharer: TestSharer | null = card ? { key: card.key, name: card.name ?? t('AI쓰발 멤버') } : null
  const [prefill, mine] = viewer ? await Promise.all([getMyAiList(viewer.id).catch(() => null), getMyCard(viewer.id).catch(() => null)]) : [null, null]
  return (
    <div className="teaser-page pcard-page">
      <Link href="/" className="teaser-logo" aria-label={t('AI쓰발')}>
        <Image src="/images/logo-black.png" alt={t('AI쓰발')} width={120} height={36} priority className="logo-ink h-8 w-auto" />
      </Link>
      <main className="pcard-main ptest">
        <ArchetypeTest questions={clientQuestions(t)} signedIn={Boolean(viewer)} sharer={sharer} channel={cardChannel(ch)} prefill={prefill} agents={mine?.agents ?? null} request={mine?.request ?? null} />
      </main>
    </div>
  )
}
