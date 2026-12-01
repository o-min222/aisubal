import { ImageResponse } from 'next/og'
import { planText } from '@/lib/ai-plans'
import type { PublicCard } from '@/lib/data/cards'
import { DICTS } from '@/i18n/dict'
import type { Locale } from '@/i18n/config'
import { makeT } from '@/i18n/translate'
import { ARCHETYPES, ARCHETYPE_COPY, COMPAT, type Archetype, type Scores } from '@/lib/archetypes'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { catSrc, catTint } from '@/components/card/mascot'
import { SITE_ORIGIN } from '@/lib/invite-share'
import { axisPoint, polygon, radarPoints, ringPolygon } from '@/lib/radar'
import { loadFont } from '@/lib/invite-og'

export type OgFormat = 'og' | 'square' | 'story'
export const OG_SIZE: Record<OgFormat, { width: number; height: number }> = { og: { width: 1200, height: 630 }, square: { width: 1080, height: 1080 }, story: { width: 1080, height: 1920 } }

/** the avatar as a data URL (a failed remote image would fail the whole render); null → initial */
async function avatarData(url: string | null): Promise<string | null> {
  if (!url || !/^https:\/\//.test(url)) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
    const type = res.headers.get('content-type') ?? ''
    if (!res.ok || !/^image\/(png|jpe?g|webp|gif)/.test(type)) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return buf.length < 4_000_000 ? `data:${type};base64,${buf.toString('base64')}` : null
  } catch {
    return null
  }
}

/** A158: a cat as a data URL for satori (no WebP there, so the PNG). public/ is read from disk (traced into this
 *  function by next.config outputFileTracingIncludes); the site URL is the fallback. Cached per instance. */
const catCache = new Map<Archetype, Promise<string | null>>()
function catData(type: Archetype): Promise<string | null> {
  let p = catCache.get(type)
  if (!p) {
    p = (async () => {
      try {
        const buf = await readFile(path.join(process.cwd(), 'public', catSrc(type, 'png')))
        return `data:image/png;base64,${buf.toString('base64')}`
      } catch {
        try {
          const res = await fetch(`${SITE_ORIGIN}${catSrc(type, 'png')}`, { signal: AbortSignal.timeout(4000) })
          return res.ok ? `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` : null
        } catch {
          return null
        }
      }
    })()
    p.then((v) => { if (!v) catCache.delete(type) })
    catCache.set(type, p)
  }
  return p
}

/** the cat on its tinted disc; a missing image leaves just the disc (never fails the render) */
function OgCat({ type, src, size }: { type: Archetype; src: string | null; size: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: 999, background: catTint(type), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} width={size * 0.88} height={size * 0.88} alt="" />}
    </div>
  )
}

/** simplified spider chart: rings, axes, the shape; type names as positioned divs (no SVG text in next/og) */
function OgRadar({ scores, accent, names, S = 250, font = 19 }: { scores: Scores; accent: string; names: string[]; S?: number; font?: number }) {
  const c = S / 2
  const r = S * 0.312
  const pts = radarPoints(scores, c, c, r)
  return (
    <div style={{ position: 'relative', width: S, height: S, display: 'flex' }}>
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} xmlns="http://www.w3.org/2000/svg">
        {[1, 2 / 3, 1 / 3].map((k) => <polygon key={k} points={ringPolygon(c, c, r * k)} fill="none" stroke="#e5e5e5" strokeWidth={2} />)}
        {ARCHETYPES.map((a, i) => {
          const p = axisPoint(i, c, c, r)
          return <line key={a} x1={c} y1={c} x2={p.x} y2={p.y} stroke="#eeeeee" strokeWidth={2} />
        })}
        <polygon points={polygon(pts)} fill={accent} fillOpacity={0.2} stroke={accent} strokeWidth={4} strokeLinejoin="round" />
      </svg>
      {ARCHETYPES.map((a, i) => {
        const p = axisPoint(i, c, c, r + font * 1.4)
        return (
          <div key={a} style={{ position: 'absolute', left: p.x - font * 3.2, top: p.y - font * 0.75, width: font * 6.4, display: 'flex', justifyContent: 'center', fontSize: font, fontWeight: 500, color: '#666' }}>{names[i]}</div>
        )
      })}
    </div>
  )
}

type Font = { name: string; data: ArrayBuffer; weight: 800 | 500; style: 'normal' }
async function fontsFor(bold: string, regular: string): Promise<Font[]> {
  const [b, r] = await Promise.all([loadFont(bold), loadFont(regular, 500)])
  return [b && { name: 'NotoKR', data: b, weight: 800 as const, style: 'normal' as const }, r && { name: 'NotoKR', data: r, weight: 500 as const, style: 'normal' as const }].filter(Boolean) as Font[]
}

/**
 * A155/A156: the card image. og = link preview (1200×630, Threads/X/KakaoTalk/Slack…); square = 1:1 and
 * story = 9:16 (Instagram) for "이미지 저장". The caller decides who may see `card` (public cards, or the owner's
 * own); null → the generic survey card with the five cats and no type.
 */
export async function renderCardOg(card: PublicCard | null, locale: Locale, format: OgFormat = 'og'): Promise<ImageResponse> {
  const t = makeT(locale, DICTS[locale])
  const size = OG_SIZE[format]
  const brand = 'AI쓰발'
  const credit = t('Boris Cherny가 말한 제품 조직의 5가지 원형 기반')
  const tall = format !== 'og'
  if (!card) {
    const head = t('나는 제품 조직에서 어떤 사람일까?')
    const sub = t('AI쓰발 프로필 카드')
    const [fonts, cats] = await Promise.all([fontsFor(head + brand + 'AI', sub + credit), Promise.all(ARCHETYPES.map(catData))])
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#fff', color: '#111', padding: tall ? '96px 80px' : '72px 80px', fontFamily: fonts.length ? 'NotoKR' : 'sans-serif' }}>
          <div style={{ display: 'flex', fontSize: 36, fontWeight: 800 }}>{brand}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <div style={{ display: 'flex', gap: 8 }}>{ARCHETYPES.map((a, i) => <OgCat key={a} type={a} src={cats[i]} size={tall ? 168 : 120} />)}</div>
            <div style={{ fontSize: tall ? 84 : 66, fontWeight: 800, lineHeight: 1.15, letterSpacing: -1.5 }}>{head}</div>
            <div style={{ fontSize: 34, fontWeight: 500, color: '#666' }}>{sub}</div>
          </div>
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 500, color: '#888' }}>{credit}</div>
        </div>
      ),
      { ...size, fonts: fonts.length ? fonts : undefined },
    )
  }

  const name = (card.name ?? t('AI쓰발 멤버')).slice(0, 20)
  const handle = card.handle ? `@${card.handle}` : ''
  const a = card.archetype
  const copy = a ? ARCHETYPE_COPY[a.primary] : null
  const typeName = copy ? t(copy.name) : ''
  const second = a?.secondary ? `+ ${t(ARCHETYPE_COPY[a.secondary].name)}` : ''
  const identity = copy ? t(copy.identity) : t('아직 유형 테스트를 하지 않았어요')
  const chips = card.stack.slice(0, format === 'story' ? 8 : 6)
  const best = a ? t(ARCHETYPE_COPY[COMPAT[a.primary].best].name) : ''
  const comp = a ? t(ARCHETYPE_COPY[COMPAT[a.primary].complement].name) : ''
  const matchLine = a ? `${t('잘 맞는 유형')}  ${best} · ${comp}` : ''
  const footer = `aisubal.vercel.app/card/${card.key}`.slice(0, 48)
  const cta = t('나도 테스트하기')
  const accent = copy?.color ?? '#111'
  const radarNames = ARCHETYPES.map((x) => t(ARCHETYPE_COPY[x].name))
  const fonts = await fontsFor(name + typeName + second + identity + brand + 'AI' + [...name][0] + cta, handle + chips.map((c) => `${c.label}· ${c.plan ? planText(c.plan, t) : ''}`).join('') + matchLine + footer + credit + (copy?.en ?? '') + radarNames.join(''))
  const [avatar, cat] = await Promise.all([avatarData(card.avatarUrl), a ? catData(a.primary) : null])
  const av = tall ? 112 : 96

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatar} width={av} height={av} style={{ borderRadius: 999, objectFit: 'cover' }} alt="" />
      ) : (
        <div style={{ width: av, height: av, borderRadius: 999, background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: av * 0.46, fontWeight: 800 }}>{[...name][0]}</div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
        <div style={{ fontSize: tall ? 50 : 44, fontWeight: 800 }}>{name}</div>
        {handle && <div style={{ fontSize: 28, fontWeight: 500, color: '#888' }}>{handle}</div>}
      </div>
      <div style={{ fontSize: 30, fontWeight: 800, color: '#111' }}>{brand}</div>
    </div>
  )
  const typeRow = copy && (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: tall ? 44 : 34, fontWeight: 800 }}>
      <div style={{ width: 22, height: 22, borderRadius: 99, background: accent }} />
      <div style={{ display: 'flex' }}>{typeName}</div>
      {typeName !== copy.en && <div style={{ display: 'flex', fontSize: tall ? 32 : 26, fontWeight: 500, color: '#888' }}>{copy.en}</div>}
      {second && <div style={{ display: 'flex', fontSize: tall ? 34 : 28, fontWeight: 800, color: '#666' }}>{second}</div>}
    </div>
  )
  const chipRow = chips.length > 0 && (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: tall ? 'center' : 'flex-start' }}>
      {chips.map((c) => (
        <div key={c.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: tall ? 28 : 24, fontWeight: 500, padding: '8px 18px', borderRadius: 999, border: `2px solid ${c.subscribed ? accent : '#e5e5e5'}`, color: '#333' }}>
          {c.label}
          {c.plan && <div style={{ display: 'flex', fontSize: tall ? 20 : 17, color: c.subscribed ? accent : '#888' }}>{`· ${planText(c.plan, t)}`}</div>}
        </div>
      ))}
    </div>
  )

  if (format === 'og') {
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#fff', color: '#111', padding: '56px 72px', fontFamily: fonts.length ? 'NotoKR' : 'sans-serif', borderTop: `14px solid ${accent}` }}>
          {header}
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            {a && <OgCat type={a.primary} src={cat} size={150} />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
              {typeRow}
              <div style={{ fontSize: a ? (locale === 'ko' ? 46 : 40) : 56, fontWeight: 800, lineHeight: 1.18, letterSpacing: -1.2 }}>{identity}</div>
            </div>
            {a && copy && <OgRadar scores={a.scores} accent={accent} names={radarNames} />}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {chipRow}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, fontWeight: 500, color: '#888' }}>
              <div style={{ display: 'flex' }}>{matchLine || credit}</div>
              <div style={{ display: 'flex' }}>{footer}</div>
            </div>
          </div>
        </div>
      ),
      { ...size, fonts: fonts.length ? fonts : undefined },
    )
  }

  const story = format === 'story'
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#fff', color: '#111', padding: story ? '120px 84px 110px' : '64px 72px', fontFamily: fonts.length ? 'NotoKR' : 'sans-serif', borderTop: `${story ? 22 : 16}px solid ${accent}` }}>
        {header}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: story ? 30 : 16, textAlign: 'center' }}>
          {a && <OgCat type={a.primary} src={cat} size={story ? 400 : 230} />}
          {typeRow}
          <div style={{ display: 'flex', fontSize: a ? (story ? 66 : 50) : 60, fontWeight: 800, lineHeight: 1.2, letterSpacing: -1.2, justifyContent: 'center', maxWidth: 900 }}>{identity}</div>
          {a && copy && story && <OgRadar scores={a.scores} accent={accent} names={radarNames} S={430} font={28} />}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: story ? 34 : 20, alignItems: 'center' }}>
          {chipRow}
          {story && <div style={{ display: 'flex', fontSize: 34, fontWeight: 800, color: '#fff', background: accent, borderRadius: 999, padding: '18px 44px' }}>{cta}</div>}
          <div style={{ display: 'flex', fontSize: story ? 30 : 24, fontWeight: 500, color: '#888' }}>{footer}</div>
          {!story && matchLine && <div style={{ display: 'flex', fontSize: 24, fontWeight: 500, color: '#888' }}>{matchLine}</div>}
        </div>
      </div>
    ),
    { ...size, fonts: fonts.length ? fonts : undefined },
  )
}
