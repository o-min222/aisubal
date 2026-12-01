import { isLocale } from '@/i18n/config'
import { renderCardOg } from '@/lib/card-og'

/** A155: card link preview / saved image. Crawlers send no cookies: ?lang= picks the language (default ko). */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  const lang = new URL(req.url).searchParams.get('lang')
  const res = await renderCardOg(decodeURIComponent(key), isLocale(lang) ? lang : 'ko')
  res.headers.set('cache-control', 'public, max-age=60, s-maxage=60')
  return res
}
