import { NextResponse } from 'next/server'
import { getMember } from '@/lib/auth'
import { snoozeCardPromo } from '@/lib/data/cards'
import { te } from '@/i18n/server'
import { TEST_PROMO_SNOOZE_DAYS } from '@/lib/test-promo'

/** t444u: 일주일간 보지 않기 on the AI 유형 검사 entry popup, kept for the member on every device */
export async function POST() {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  try {
    return NextResponse.json({ state: await snoozeCardPromo(member.id, TEST_PROMO_SNOOZE_DAYS) })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 입력값을 확인해 주세요.') }, { status: 400 })
  }
}
