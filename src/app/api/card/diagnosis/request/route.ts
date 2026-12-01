import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getMember } from '@/lib/auth'
import { cancelDiagnosisRequest, requestDiagnosis } from '@/lib/data/cards'
import { te } from '@/i18n/server'

/** A158: 내 에이전트에게 진단 요청. POST = ask my agents (7 days; applied when one answers), DELETE = take it back. */
export async function POST() {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  try {
    const card = await requestDiagnosis(member.id)
    revalidatePath('/me/card')
    return NextResponse.json({ card })
  } catch (e) {
    const none = e instanceof Error && e.message.includes('card_no_agent')
    return NextResponse.json({ error: await te(none ? '연결된 에이전트가 없어요. 에이전트를 등록하면 요청할 수 있어요.' : '요청하지 못했어요. 잠시 후 다시 시도해 주세요.') }, { status: none ? 409 : 400 })
  }
}

export async function DELETE() {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  try {
    const card = await cancelDiagnosisRequest(member.id)
    revalidatePath('/me/card')
    return NextResponse.json({ card })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 잠시 후 다시 시도해 주세요.') }, { status: 400 })
  }
}
