import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { joinWaitlist, waitlistCount, JoinError } from '@/lib/data/public-waitlist'
import { JOIN_REASON_MAX, joinAnswerError, joinEmailError, joinRef, joinSource } from '@/lib/join-rules'
import { cardChannel } from '@/lib/archetypes'
import { scoreLetters } from '@/lib/archetype-quiz'
import { toolItems } from '@/lib/card-tools'
import { getLocale, te } from '@/i18n/server'

const schema = z.object({
  email: z.string().max(320),
  // A152: both required (checked below with a readable message); the cap here only bounds the body
  expectation: z.string().max(4000).nullish(),
  aiExperience: z.string().max(4000).nullish(),
  reason: z.string().max(2000).nullish(),
  source: z.string().max(64).nullish(),
  ref: z.string().max(64).nullish(), // A155: the shared card they came from
  channel: z.string().max(20).nullish(), // A156: which share button brought them (threads, x, …)
  // A156: the survey they took signed-out — letters only; the type is computed here and never sent back
  quiz: z.object({ letters: z.array(z.string().max(2)).max(10), items: z.array(z.object({ label: z.string().max(80), subscribed: z.boolean().optional() })).max(40).nullish() }).nullish(),
  website: z.string().max(200).nullish(), // honeypot: people never fill it
})

/** a coarse per-client key for the rate limit; the raw IP is never stored */
function clientKey(req: NextRequest): string | null {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip')
  return ip ? createHash('sha256').update(`aisubal-join:${ip}`).digest('hex').slice(0, 32) : null
}

/** A57: live count for /join */
export async function GET() {
  const waiting = await waitlistCount().catch(() => null)
  return NextResponse.json({ waiting }, { headers: { 'cache-control': 'no-store' } })
}

/** A57: public sign-up (A152: with the two required answers). The answer is the same whether or not the email was already on the list, and never includes the survey's type (A156: members only). */
export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: await te('요청 형식이 올바르지 않아요.') }, { status: 400 })
  const { email, expectation, aiExperience, reason, source, website, ref, channel, quiz } = parsed.data
  if (website) return NextResponse.json({ ok: true, waiting: await waitlistCount().catch(() => null) }, { status: 201 })
  const bad = joinEmailError(email)
  if (bad) return NextResponse.json({ error: await te(bad) }, { status: 400 })
  for (const [q, v] of [['expectation', expectation], ['aiExperience', aiExperience]] as const) {
    const m = joinAnswerError(q, v)
    if (m) return NextResponse.json({ error: await te(m), field: q }, { status: 400 })
  }
  if (reason && reason.trim().length > JOIN_REASON_MAX) return NextResponse.json({ error: await te('300자까지 쓸 수 있어요.') }, { status: 400 })
  const scored = quiz ? scoreLetters(quiz.letters) : null
  const items = quiz ? toolItems(quiz.items ?? null) : null
  const tools = Array.isArray(items) ? items : []
  const quizRow = scored ? { answers: scored.answers, use: tools.map((i) => i.label), subscribe: tools.filter((i) => i.subscribed).map((i) => i.label) } : null
  try {
    const r = await joinWaitlist({ email, expectation: (expectation ?? '').trim(), aiExperience: (aiExperience ?? '').trim(), reason: reason ?? null, source: joinSource(source), locale: await getLocale(), client: clientKey(req), ref: joinRef(ref), archetype: scored?.result.primary ?? null, channel: cardChannel(channel), quiz: quizRow })
    return NextResponse.json({ ok: true, waiting: r.waiting }, { status: 201 })
  } catch (e) {
    const m = e instanceof JoinError ? e.message : ''
    if (m.includes('waitlist_rate')) return NextResponse.json({ error: await te('잠시 후 다시 시도해 주세요.') }, { status: 429 })
    if (m.includes('waitlist_bad_expectation')) return NextResponse.json({ error: await te('10자 이상 적어 주세요.'), field: 'expectation' }, { status: 400 })
    if (m.includes('waitlist_bad_ai_experience')) return NextResponse.json({ error: await te('10자 이상 적어 주세요.'), field: 'aiExperience' }, { status: 400 })
    if (m.includes('waitlist_bad_email')) return NextResponse.json({ error: await te('이메일 주소를 확인해 주세요.') }, { status: 400 })
    console.error('[join] failed', e)
    return NextResponse.json({ error: await te('처리에 실패했어요.') }, { status: 500 })
  }
}
