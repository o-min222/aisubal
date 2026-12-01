import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getMember } from '@/lib/auth'
import { cancelDiagnosisRequest, requestDiagnosis } from '@/lib/data/cards'
import { te } from '@/i18n/server'

/** A158/A162: 내 에이전트에게 요청. POST {tokenIds?} = ask all my ready agents or the picked ones (7 days; each answer applies), DELETE = take it back. */
export async function POST(req: Request) {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  try {
    const body = (await req.json().catch(() => null)) as { tokenIds?: unknown } | null
    const ids = Array.isArray(body?.tokenIds) ? body.tokenIds.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)).slice(0, 20) : null
    if (ids && !ids.length) return NextResponse.json({ error: await te('요청할 에이전트를 골라 주세요.') }, { status: 400 })
    const card = await requestDiagnosis(member.id, ids)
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
