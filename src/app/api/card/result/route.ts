import { NextResponse } from 'next/server'
import { getMember } from '@/lib/auth'
import { saveCardResult } from '@/lib/data/cards'
import { QUESTIONS, isArchetype } from '@/lib/archetypes'
import { te } from '@/i18n/server'

/** A155: save my archetype test (ten answers, one archetype id each). Signed-out visitors keep theirs in the browser. */
export async function POST(req: Request) {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { answers?: unknown } | null
  const answers = Array.isArray(body?.answers) ? body!.answers : null
  if (!answers || answers.length !== QUESTIONS.length || !answers.every(isArchetype)) {
    return NextResponse.json({ error: await te('형식이 올바르지 않아요.') }, { status: 400 })
  }
  try {
    return NextResponse.json({ card: await saveCardResult(member.id, answers) })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 입력값을 확인해 주세요.') }, { status: 400 })
  }
}
