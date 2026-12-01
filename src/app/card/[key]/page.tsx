import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import { getMember } from '@/lib/auth'
import { getMyCard, getPublicCard, recordCardVisit } from '@/lib/data/cards'
import { isLinkPreviewBot } from '@/lib/share-teaser'
import { ARCHETYPE_COPY, CARD_KEY_RE, cardChannel, cardPath } from '@/lib/archetypes'
import { SITE_ORIGIN } from '@/lib/invite-share'
import { LOCALE_META, isLocale } from '@/i18n/config'
import { DICTS } from '@/i18n/dict'
import { makeT } from '@/i18n/translate'
import { getLocale, getT } from '@/i18n/server'
import { PublicChrome } from '@/components/shell/public-chrome'
import { ProfileCard } from '@/components/card/profile-card'
import { TypeDetail } from '@/components/card/type-detail'
import { ShareButton } from '@/components/card/share-button'
import { ChemistryList } from '@/components/card/chemistry-list'
import { shareText } from '@/lib/card-share-text'
import { MyVsYours } from '@/components/card/archetype-test'

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ lang?: string; preview?: string; ch?: string }> }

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

/** A155/A156: a member's public profile card (only when they turned the public link on), in full for anyone, signed-out too. ?ch= counts the share channel. */
export default async function CardPage({ params, searchParams }: Props) {
  const { key: raw } = await params
  const key = decodeURIComponent(raw)
  const card = await loadCard(key)
  if (!card) notFound()
  // dev only: DEV_BYPASS_AUTH signs everyone in, so ?preview=guest shows the signed-out page
  const sp = await searchParams
  const guest = process.env.NODE_ENV !== 'production' && sp.preview === 'guest'
  const viewer = guest ? null : await getMember().catch(() => null)
  const isOwner = viewer?.id === card.memberId
  const channel = cardChannel(sp.ch)
  // A156: one view per real page load (link-preview bots and prefetches don't count; SQL skips the owner)
  const h = await headers()
  const ua = h.get('user-agent') ?? ''
  const realView = !isOwner && !isLinkPreviewBot(ua) && !/bot|crawl|spider|preview/i.test(ua) && h.get('sec-fetch-mode') === 'navigate' && !h.get('next-router-prefetch')
  const [viewerCard] = await Promise.all([viewer && !isOwner ? getMyCard(viewer.id).catch(() => null) : null, realView ? recordCardVisit(card.key, channel).catch(() => undefined) : null])
  const viewerType = viewerCard?.archetype?.primary ?? null
  const t = await getT()
  const name = card.name ?? t('AI쓰발 멤버')
  const text = shareText(t, { mine: isOwner, name, type: card.archetype ? t(ARCHETYPE_COPY[card.archetype.primary].name) : null })
  // the survey link keeps the referral (card key) and the channel that brought this visitor
  const testHref = `/card/test?from=${encodeURIComponent(card.key)}${channel ? `&ch=${channel}` : ''}`

  return (
    <PublicChrome viewer={viewer}>
      <div className="pres-page">
      <ProfileCard card={card} action={<ShareButton cardKey={card.key} text={text} own={isOwner} />} />
      {!isOwner && (
        <section className="pcard-cta">
          <p className="pcard-cta-title">{viewerType ? t('내 카드도 만들어 보세요') : t('나는 어떤 유형일까?')}</p>
          <Link href={viewer ? (viewerType ? '/me/card' : '/card/test') : testHref} className="btn btn-primary min-h-[44px] rounded-full w-full justify-center">
            {viewer ? (viewerType ? t('내 카드 보기') : t('테스트하고 내 카드 만들기')) : t('나도 테스트하기')}
          </Link>
          {!viewer && <p className="pcard-cta-sub">{t('3분이면 끝나요. 누구나 답할 수 있고, 결과는 AI쓰발 멤버가 되면 볼 수 있어요.')}</p>}
        </section>
      )}
      {isOwner && (
        <Link href="/me/card" className="btn btn-secondary min-h-[44px] rounded-full w-full justify-center">
          {t('카드 설정')}
        </Link>
      )}
      {card.archetype && !isOwner && viewerType && <MyVsYours owner={card.archetype.primary} ownerName={name} viewerType={viewerType} />}
      {/* A162: the rest folds away under the result */}
      <div className="pres-sections">
        {card.archetype && card.chemistry.length > 0 && (
          <details className="pres-sec" open>
            <summary>{t('{name}님과 잘 맞는 사람', { name })}<small>{card.chemistry.length}</small></summary>
            <ChemistryList me={card.archetype.primary} people={card.chemistry} owner={false} name={name} />
          </details>
        )}
        {card.archetype && (
          <details className="pres-sec">
            <summary>{t('{type} 자세히', { type: t(ARCHETYPE_COPY[card.archetype.primary].name) })}</summary>
            <TypeDetail type={card.archetype.primary} secondary={card.archetype.secondary} />
          </details>
        )}
      </div>
      </div>
    </PublicChrome>
  )
}
