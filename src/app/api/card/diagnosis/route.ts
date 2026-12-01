import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getMember } from '@/lib/auth'
import { confirmDiagnosis, discardDiagnosis } from '@/lib/data/cards'
import { te } from '@/i18n/server'

/** A157: the member decides on their agent's pending diagnosis. POST = 확정 (applyItems: also add the suggested AI items), DELETE = 버리기. */
export async function POST(req: Request) {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { applyItems?: unknown } | null
  try {
    const card = await confirmDiagnosis(member.id, body?.applyItems === true)
    revalidatePath('/me/card')
    return NextResponse.json({ card })
  } catch (e) {
    const gone = e instanceof Error && e.message.includes('card_no_diagnosis')
    return NextResponse.json({ error: await te(gone ? '확정할 진단이 없어요. 이미 처리했을 수 있어요.' : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.') }, { status: gone ? 404 : 400 })
  }
}

export async function DELETE() {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  try {
    const card = await discardDiagnosis(member.id)
    revalidatePath('/me/card')
    return NextResponse.json({ card })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 잠시 후 다시 시도해 주세요.') }, { status: 400 })
  }
}
