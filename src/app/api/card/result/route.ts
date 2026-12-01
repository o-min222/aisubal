import { NextResponse } from 'next/server'
import { getMember } from '@/lib/auth'
import { getMyCard, saveCardResult, setMyAiList } from '@/lib/data/cards'
import { getMyAiList } from '@/lib/data/profile-stack'
import { mergeToolItems, toolItems } from '@/lib/card-tools'
import { scoreLetters } from '@/lib/archetype-quiz'
import { te } from '@/i18n/server'

/**
 * A155/A156: a member's survey. Members only — the type is computed here from the letters (never in the
 * browser) and saved to their card; the tools answer replaces their profile 활용하는 AI list (kept names keep
 * their settings). Signed-out visitors get 401 and no type.
 */
export async function POST(req: Request) {
  const member = await getMember()
  if (!member) return NextResponse.json({ error: await te('결과는 AI쓰발 멤버만 볼 수 있어요.') }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { letters?: unknown; items?: unknown; mode?: unknown } | null
  const scored = scoreLetters(body?.letters)
  const items = toolItems(body?.items)
  if (!scored || items === 'invalid') return NextResponse.json({ error: await te('형식이 올바르지 않아요.') }, { status: 400 })
  try {
    // claim: answers kept from before joining fill an empty card only; their tools are added, nothing is removed
    const claim = body?.mode === 'claim'
    if (claim) {
      const cur = await getMyCard(member.id)
      if (cur?.archetype) return NextResponse.json({ card: cur, claimed: false })
    }
    let card = await saveCardResult(member.id, scored.answers)
    if (items) card = await setMyAiList(member.id, claim ? mergeToolItems(await getMyAiList(member.id), items) : items)
    return NextResponse.json({ card, claimed: claim })
  } catch {
    return NextResponse.json({ error: await te('저장하지 못했어요. 입력값을 확인해 주세요.') }, { status: 400 })
  }
}
