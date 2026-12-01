import { isLocale } from '@/i18n/config'
import { getMember } from '@/lib/auth'
import { CARD_KEY_RE } from '@/lib/archetypes'
import { getMyCard, getPublicCard, type PublicCard } from '@/lib/data/cards'
import { renderCardOg, type OgFormat } from '@/lib/card-og'

const FORMATS: OgFormat[] = ['og', 'square', 'story']

/**
 * A155/A156: card link preview / saved image. Crawlers send no cookies: ?lang= picks the language (default ko),
 * ?format= og | square (1:1) | story (9:16). Only an opted-in card is drawn for everyone; the owner may also draw
 * their own private card (not cached). Anything else gets the generic card — never a type that isn't public.
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key: raw } = await params
  const key = decodeURIComponent(raw)
  const sp = new URL(req.url).searchParams
  const lang = sp.get('lang')
  const format = FORMATS.find((f) => f === sp.get('format')) ?? 'og'
  let card: PublicCard | null = CARD_KEY_RE.test(key) ? await getPublicCard(key).catch(() => null) : null
  let mine = false
  if (!card && CARD_KEY_RE.test(key)) {
    const me = await getMember().catch(() => null)
    const own = me ? await getMyCard(me.id).catch(() => null) : null
    if (own && (own.key === key.toLowerCase() || own.memberId === key)) {
      const { settings: _s, referrals: _r, channels: _c, ...pub } = own
      card = pub
      mine = true
    }
  }
  const res = await renderCardOg(card, isLocale(lang) ? lang : 'ko', format)
  // own=1: the owner's download link (/me/card) — never cached in the CDN, so a private card can't leak or go stale
  res.headers.set('cache-control', mine || sp.get('own') === '1' ? 'private, no-store' : 'public, max-age=60, s-maxage=60')
  if (format !== 'og') res.headers.set('content-disposition', `inline; filename="aisubal-card-${format}.png"`)
  return res
}
