import { NextResponse } from 'next/server'
import { getMember } from '@/lib/auth'
import { setCardSettings, type CardSettings } from '@/lib/data/cards'
import { te } from '@/i18n/server'

const KEYS = ['isPublic', 'showAi', 'showSubs', 'agentTest', 'showEvidence'] as const

/** A155: card settings (public link on/off, which stack groups show, whether my agent may take the test for me) */
export async function PATCH(req: Request) {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('인증이 필요합니다.') }, { status: 401 })
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const patch: Partial<CardSettings> = {}
  for (const k of KEYS) if (typeof body?.[k] === 'boolean') patch[k] = body[k] as boolean
  if (!Object.keys(patch).length) return NextResponse.json({ error: await te('형식이 올바르지 않아요.') }, { status: 400 })
  try {
    return NextResponse.json({ card: await setCardSettings(member.id, patch) })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 입력값을 확인해 주세요.') }, { status: 400 })
  }
}
