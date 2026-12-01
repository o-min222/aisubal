import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { getMember } from '@/lib/auth'
import { getMyCard, type OwnerCard } from '@/lib/data/cards'
import { ARCHETYPE_COPY, cardPath } from '@/lib/archetypes'
import { BASIS_LABEL } from '@/lib/card-blend'
import { FUN_TESTS, TESTS_HUB_PATH, type FunTest } from '@/lib/fun-tests'
import { SITE_ORIGIN } from '@/lib/invite-share'
import { OG_DEFAULT } from '@/lib/og'
import { PublicChrome } from '@/components/shell/public-chrome'
import { getT } from '@/i18n/server'
import { Mascot } from '@/components/card/mascot'
import { AgentDiagnose } from '@/components/card/agent-diagnose'

type Props = { searchParams: Promise<{ preview?: string }> }
type T = Awaited<ReturnType<typeof getT>>

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT()
  const title = t('AI 유형 검사')
  const description = t('해 보고, 결과를 카드로 공유하는 AI 유형 검사 모음')
  return { title, description, openGraph: { title, description, url: `${SITE_ORIGIN}${TESTS_HUB_PATH}`, siteName: 'AI쓰발', type: 'website', images: [OG_DEFAULT] }, twitter: { card: 'summary_large_image', title, description, images: [OG_DEFAULT.url] } }
}

/** the member's own state for a test (only the AI type test has one so far) */
function mine(test: FunTest, card: OwnerCard | null) {
  if (test.id !== 'ai-type' || !card?.archetype) return null
  return { type: card.archetype.primary, basis: card.archetype.basis, publicHref: card.settings.isPublic ? cardPath(card.key) : null }
}

function TestRow({ test, card, signedIn, t }: { test: FunTest; card: OwnerCard | null; signedIn: boolean; t: T }) {
  const me = mine(test, card)
  return (
    <article className="card ftest">
      <div className="ftest-thumbs" aria-hidden>
        {test.thumbs.map((a) => (
          <Mascot key={a} type={a} size={52} />
        ))}
      </div>
      <div className="ftest-body">
        <h2 className="ftest-title">{t(test.title)}</h2>
        <p className="ftest-blurb">{t(test.blurb)}</p>
        <p className="ftest-meta">
          {t('{n}문항', { n: String(test.questions) })} · {t('약 {n}분', { n: String(test.minutes) })}
          {test.membersOnlyResult && !signedIn && <> · {t('결과는 멤버만 볼 수 있어요')}</>}
        </p>
        {me && (
          <p className="ftest-mine">
            <Mascot type={me.type} size={28} />
            <span>
              {t('내 유형')} <b>{t(ARCHETYPE_COPY[me.type].name)}</b> <small>· {t(BASIS_LABEL[me.basis])}</small>
            </span>
          </p>
        )}
        <div className="ftest-actions">
          <Link href={test.href} className="btn btn-primary btn-sm min-h-[40px] rounded-full">
            {me ? t('다시 하기') : t('시작하기')} <ArrowRight className="w-4 h-4" />
          </Link>
          {signedIn && me && (
            <Link href={test.resultHref} className="btn btn-secondary btn-sm min-h-[40px] rounded-full">
              {t('내 결과 보기')}
            </Link>
          )}
          {me?.publicHref && (
            <Link href={me.publicHref} className="btn btn-secondary btn-sm min-h-[40px] rounded-full">
              {t('내 카드')}
            </Link>
          )}
        </div>
        {/* A158: the optional agent path (a more accurate type, blended with the survey) */}
        {test.id === 'ai-type' && (
          <div className="ftest-agent">
            <AgentDiagnose signedIn={signedIn} joinHref="/join?from=tests" compact agents={card?.agents ?? null} request={card?.request ?? null} hasAi={Boolean(card?.archetype && card.archetype.basis !== 'survey')} />
          </div>
        )}
      </div>
    </article>
  )
}

/**
 * A158: 테스트 — the fun, shareable tests (registry: src/lib/fun-tests.ts). Open to everyone so a shared link
 * works signed out; each test keeps its own rule for who sees a result. Agents get the same list from profile_tests_list.
 */
export default async function TestsPage({ searchParams }: Props) {
  const { preview } = await searchParams
  const guest = process.env.NODE_ENV !== 'production' && preview === 'guest'
  const viewer = guest ? null : await getMember().catch(() => null)
  const card = viewer ? await getMyCard(viewer.id).catch(() => null) : null
  const t = await getT()
  return (
    <PublicChrome viewer={viewer} className="ftests">
      <header className="ftests-head">
        <h1>{t('AI 유형 검사')}</h1>
        <p>{t('해 보고, 결과를 카드로 공유하는 AI 유형 검사 모음')}</p>
      </header>
      {FUN_TESTS.map((test) => (
        <TestRow key={test.id} test={test} card={card} signedIn={Boolean(viewer)} t={t} />
      ))}
      <p className="ftests-more">{t('새 테스트가 생기면 여기에 추가돼요.')}</p>
      {!viewer && (
        <p className="ftests-more">
          {t('이미 멤버라면')}{' '}
          <Link href="/" className="underline">
            {t('로그인')}
          </Link>
        </p>
      )}
    </PublicChrome>
  )
}
