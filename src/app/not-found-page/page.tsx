import { notFound } from 'next/navigation'
import { getT } from '@/i18n/server'

export async function generateMetadata() {
  const t = await getT()
  return { title: t('페이지를 찾을 수 없어요 · AI쓰발'), robots: { index: false } }
}

/** A149: the middleware rewrites signed-out requests for unknown paths here, so they get the 404 page and status. */
export default function SignedOutNotFound() {
  notFound()
}
