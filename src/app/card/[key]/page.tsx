import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getMember } from '@/lib/auth'
import { getMyCard, getPublicCard } from '@/lib/data/cards'
import { ARCHETYPE_COPY, CARD_KEY_RE, cardPath } from '@/lib/archetypes'
import { SITE_ORIGIN } from '@/lib/invite-share'
import { LOCALE_META, isLocale } from '@/i18n/config'
import { DICTS } from '@/i18n/dict'
import { makeT } from '@/i18n/translate'
import { getLocale, getT } from '@/i18n/server'
import { ProfileCard } from '@/components/card/profile-card'
import { TypeDetail } from '@/components/card/type-detail'
import { CardShare } from '@/components/card/card-share'
import { MyVsYours } from '@/components/card/archetype-test'

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ lang?: string; preview?: string }> }

const loadCard = async (key: string) => (CARD_KEY_RE.test(key) ? getPublicCard(key).catch(() => null) : null)

/** OG for Threads / X / KakaoTalk: the crawler has no cookies, so ?lang= picks the language */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { key } = await params
  const { lang } = await searchParams
  const locale = isLocale(lang) ? lang : await getLocale()
  const t = makeT(locale, DICTS[locale])
  const card = await loadCard(decodeURIComponent(key))
  if (!card) return { title: t('AI쓰발'), robots: { index: false, follow: false } }
  const name = card.name ?? t('AI쓰발 멤버')
  const type = card.archetype ? t(ARCHETYPE_COPY[card.archetype.primary].name) : null
  const title = type ? t('{name}님은 {type}', { name, type }) : t('{name}님의 AI 프로필 카드', { name })
  const description = card.archetype ? `${t(ARCHETYPE_COPY[card.archetype.primary].identity)} · ${t('나도 테스트하기')}` : t('쓰는 AI와 제품 조직 유형을 담은 카드')
  const image = { url: `${cardPath(card.key)}/og?lang=${locale}`, width: 1200, height: 630, alt: title }
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, url: `${SITE_ORIGIN}${cardPath(card.key)}`, siteName: 'AI쓰발', type: 'profile', locale: LOCALE_META[locale].og, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  }
}

/** A155: a member's public profile card (only when they turned the public link on). Signed-out visitors can view it. */
export default async function CardPage({ params, searchParams }: Props) {
  const { key: raw } = await params
  const key = decodeURIComponent(raw)
  const card = await loadCard(key)
  if (!card) notFound()
  // dev only: DEV_BYPASS_AUTH signs everyone in, so ?preview=guest shows the signed-out page
  const guest = process.env.NODE_ENV !== 'production' && (await searchParams).preview === 'guest'
  const viewer = guest ? null : await getMember().catch(() => null)
  const isOwner = viewer?.id === card.memberId
  const viewerType = viewer && !isOwner ? ((await getMyCard(viewer.id).catch(() => null))?.archetype?.primary ?? null) : null
  const t = await getT()
  const name = card.name ?? t('AI쓰발 멤버')
  const teaser = card.archetype ? t('{name}님은 {type}. 나는 어떤 유형일까?', { name, type: t(ARCHETYPE_COPY[card.archetype.primary].name) }) : t('{name}님의 AI 프로필 카드', { name })
  const testHref = `/card/test?from=${encodeURIComponent(card.key)}`

  return (
    <div className="teaser-page pcard-page">
      <Link href="/" className="teaser-logo" aria-label={t('AI쓰발')}>
        <Image src="/images/logo-black.png" alt={t('AI쓰발')} width={120} height={36} priority className="logo-ink h-8 w-auto" />
      </Link>
      <main className="pcard-main">
        <ProfileCard card={card} />
        <CardShare cardKey={card.key} teaser={teaser} />
        {!isOwner && (
          <section className="pcard-cta">
            <p className="pcard-cta-title">{viewerType ? t('내 카드도 만들어 보세요') : t('나는 어떤 유형일까?')}</p>
            <Link href={viewer ? (viewerType ? '/me/card' : '/card/test') : testHref} className="btn btn-primary min-h-[44px] rounded-full w-full justify-center">
              {viewer ? (viewerType ? t('내 카드 보기') : t('테스트하고 내 카드 만들기')) : t('나도 테스트하기')}
            </Link>
            {!viewer && <p className="pcard-cta-sub">{t('2분이면 끝나요. AI쓰발은 초대제라, 결과를 본 뒤 대기 명단에 올릴 수 있어요.')}</p>}
          </section>
        )}
        {isOwner && <Link href="/me/card" className="btn btn-secondary min-h-[44px] rounded-full w-full justify-center">{t('카드 설정')}</Link>}
        {card.archetype && !isOwner && (
          <MyVsYours owner={card.archetype.primary} ownerName={name} viewerType={viewerType} cardKey={card.key} />
        )}
        {card.archetype && <TypeDetail type={card.archetype.primary} secondary={card.archetype.secondary} />}
      </main>
    </div>
  )
}
