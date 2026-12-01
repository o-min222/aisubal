import { ImageResponse } from 'next/og'
import { getPublicCard } from '@/lib/data/cards'
import { DICTS } from '@/i18n/dict'
import type { Locale } from '@/i18n/config'
import { makeT } from '@/i18n/translate'
import { ARCHETYPES, ARCHETYPE_COPY, CARD_KEY_RE, COMPAT, type Scores } from '@/lib/archetypes'
import { axisPoint, polygon, radarPoints, ringPolygon } from '@/lib/radar'
import { loadFont } from '@/lib/invite-og'

const SIZE = { width: 1200, height: 630 }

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

/** simplified spider chart: rings, axes, the shape; type names as positioned divs (no SVG text in next/og) */
function OgRadar({ scores, accent, names }: { scores: Scores; accent: string; names: string[] }) {
  const S = 250
  const c = S / 2
  const r = 78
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
        const p = axisPoint(i, c, c, r + 26)
        return (
          <div key={a} style={{ position: 'absolute', left: p.x - 60, top: p.y - 14, width: 120, display: 'flex', justifyContent: 'center', fontSize: 19, fontWeight: 500, color: '#666' }}>{names[i]}</div>
        )
      })}
    </div>
  )
}

/**
 * A155: link preview for /card/{key} (Threads, X, KakaoTalk, Slack…) and the "이미지 저장" file.
 * Only opted-in cards are drawn; anything else gets the generic test card.
 */
export async function renderCardOg(key: string, locale: Locale): Promise<ImageResponse> {
  const t = makeT(locale, DICTS[locale])
  const card = CARD_KEY_RE.test(key) ? await getPublicCard(key).catch(() => null) : null
  const brand = 'AI쓰발'
  const credit = t('Boris Cherny가 말한 제품 조직의 5가지 원형 기반')
  if (!card) {
    const head = t('나는 제품 조직에서 어떤 사람일까?')
    const sub = t('AI쓰발 프로필 카드')
    const bold = await loadFont(head + brand + 'AI')
    const reg = await loadFont(sub + credit, 500)
    const fonts = [bold && { name: 'NotoKR', data: bold, weight: 800 as const, style: 'normal' as const }, reg && { name: 'NotoKR', data: reg, weight: 500 as const, style: 'normal' as const }].filter(Boolean) as { name: string; data: ArrayBuffer; weight: 800 | 500; style: 'normal' }[]
    return new ImageResponse(
      (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#fff', color: '#111', padding: '72px 80px', fontFamily: fonts.length ? 'NotoKR' : 'sans-serif' }}>
          <div style={{ display: 'flex', fontSize: 36, fontWeight: 800 }}>{brand}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.15, letterSpacing: -1.5 }}>{head}</div>
            <div style={{ fontSize: 34, fontWeight: 500, color: '#666' }}>{sub}</div>
          </div>
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 500, color: '#888' }}>{credit}</div>
        </div>
      ),
      { ...SIZE, fonts: fonts.length ? fonts : undefined },
    )
  }

  const name = (card.name ?? t('AI쓰발 멤버')).slice(0, 20)
  const handle = card.handle ? `@${card.handle}` : ''
  const a = card.archetype
  const copy = a ? ARCHETYPE_COPY[a.primary] : null
  const typeName = copy ? t(copy.name) : ''
  const second = a?.secondary ? `+ ${t(ARCHETYPE_COPY[a.secondary].name)}` : ''
  const identity = copy ? t(copy.identity) : t('아직 유형 테스트를 하지 않았어요')
  const chips = [...card.ai, ...card.subs].filter((v, i, arr) => arr.indexOf(v) === i).slice(0, 6)
  const best = a ? t(ARCHETYPE_COPY[COMPAT[a.primary].best].name) : ''
  const comp = a ? t(ARCHETYPE_COPY[COMPAT[a.primary].complement].name) : ''
  const matchLine = a ? `${t('잘 맞는 유형')}  ${best} · ${comp}` : ''
  const footer = `aisubal.vercel.app/card/${card.key}`.slice(0, 48)
  const accent = copy?.color ?? '#111'
  const radarNames = ARCHETYPES.map((x) => t(ARCHETYPE_COPY[x].name))
  const bold = await loadFont(name + typeName + second + identity + brand + 'AI' + [...name][0])
  const reg = await loadFont(handle + chips.join('') + matchLine + footer + credit + (copy?.en ?? '') + radarNames.join(''), 500)
  const fonts = [bold && { name: 'NotoKR', data: bold, weight: 800 as const, style: 'normal' as const }, reg && { name: 'NotoKR', data: reg, weight: 500 as const, style: 'normal' as const }].filter(Boolean) as { name: string; data: ArrayBuffer; weight: 800 | 500; style: 'normal' }[]
  const avatar = await avatarData(card.avatarUrl)

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: '#fff', color: '#111', padding: '60px 72px', fontFamily: fonts.length ? 'NotoKR' : 'sans-serif', borderTop: `14px solid ${accent}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} width={96} height={96} style={{ borderRadius: 999, objectFit: 'cover' }} alt="" />
          ) : (
            <div style={{ width: 96, height: 96, borderRadius: 999, background: '#111', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 44, fontWeight: 800 }}>{[...name][0]}</div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
            <div style={{ fontSize: 44, fontWeight: 800 }}>{name}</div>
            {handle && <div style={{ fontSize: 28, fontWeight: 500, color: '#888' }}>{handle}</div>}
          </div>
          <div style={{ fontSize: 30, fontWeight: 800, color: '#111' }}>{brand}</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flex: 1 }}>
          {copy && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 34, fontWeight: 800 }}>
              <div style={{ width: 22, height: 22, borderRadius: 99, background: accent }} />
              <div style={{ display: 'flex' }}>{typeName}</div>
              {typeName !== copy.en && <div style={{ display: 'flex', fontSize: 26, fontWeight: 500, color: '#888' }}>{copy.en}</div>}
              {second && <div style={{ display: 'flex', fontSize: 28, fontWeight: 800, color: '#666' }}>{second}</div>}
            </div>
          )}
          <div style={{ fontSize: a ? (locale === 'ko' ? 52 : 46) : 56, fontWeight: 800, lineHeight: 1.18, letterSpacing: -1.2 }}>{identity}</div>
        </div>
        {a && copy && <OgRadar scores={a.scores} accent={accent} names={radarNames} />}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {chips.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {chips.map((c) => (
                <div key={c} style={{ display: 'flex', fontSize: 24, fontWeight: 500, padding: '8px 18px', borderRadius: 999, border: '2px solid #e5e5e5', color: '#333' }}>{c}</div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, fontWeight: 500, color: '#888' }}>
            <div style={{ display: 'flex' }}>{matchLine || credit}</div>
            <div style={{ display: 'flex' }}>{footer}</div>
          </div>
        </div>
      </div>
    ),
    { ...SIZE, fonts: fonts.length ? fonts : undefined },
  )
}
