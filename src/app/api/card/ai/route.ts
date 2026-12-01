import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getMember } from '@/lib/auth'
import { removeAiPart } from '@/lib/data/cards'
import { te } from '@/i18n/server'

/** A158/A162 undo: DELETE takes one agent's diagnosis (?agent=<key>) or all of them out of my type (the survey result stays). */
export async function DELETE(req: Request) {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  try {
    const agent = new URL(req.url).searchParams.get('agent')
    const card = await removeAiPart(member.id, agent && agent.length <= 80 ? agent : null)
    revalidatePath('/me/card')
    return NextResponse.json({ card })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 잠시 후 다시 시도해 주세요.') }, { status: 400 })
  }
}
