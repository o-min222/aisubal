import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ARCHETYPES } from '@/lib/archetypes'
import { QUESTIONS, clientQuestions, scoreLetters } from '@/lib/archetype-quiz'
import { ARCHETYPE_PROFILE } from '@/lib/archetype-profiles'
import { mergeToolItems, toolItems } from '@/lib/card-tools'
import { itemsFromLists } from '@/lib/data/profile-stack'
import { parseCard } from '@/lib/data/cards'
import { questionsForAgent } from '@/lib/card-agent'
import { parseLocalQuiz } from '@/components/card/archetype-test'
import en from '@/i18n/dict/en'

const walk = (d: string, out: string[] = []): string[] => {
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(n)) out.push(p)
  }
  return out
}
const SRC = walk('src')
const read = (p: string) => readFileSync(p, 'utf8')

describe('A156 members-only result: no type in the browser', () => {
  it("no 'use client' module imports the letter → type mapping (or the agent module that uses it)", () => {
    for (const f of SRC) {
      const s = read(f)
      if (!/^['"]use client['"]/m.test(s)) continue
      expect(s, f).not.toMatch(/from '@\/lib\/archetype-quiz'|from '@\/lib\/card-agent'/)
    }
  })
  it('the questions the browser gets carry letters and text only', () => {
    const q = clientQuestions((k) => k)
    expect(q).toHaveLength(10)
    const json = JSON.stringify(q)
    for (const a of ARCHETYPES) expect(json).not.toContain(`"${a}"`)
    expect(q.every((x) => x.options.map((o) => o.id).join('') === 'abcde')).toBe(true)
  })
  it('the result API needs a member before it scores; the join API never answers with a type', () => {
    const result = read('src/app/api/card/result/route.ts')
    expect(result.indexOf('if (!member) return')).toBeGreaterThan(0)
    expect(result.indexOf('if (!member) return')).toBeLessThan(result.indexOf('scoreLetters('))
    const join = read('src/app/api/join/route.ts')
    for (const m of join.matchAll(/NextResponse\.json\(\{([^}]*)\}/g)) expect(m[1]).not.toMatch(/archetype|primary|scored/)
    expect(read('src/app/join/page.tsx')).not.toMatch(/ARCHETYPE_COPY|type\?: string/)
    expect(read('src/components/card/archetype-test.tsx')).not.toMatch(/scoreAnswers|displayOrder|TypeDetail/)
  })
  it('the OG image draws only a public card, or the owner\u2019s own (never cached in the CDN)', () => {
    const og = read('src/app/card/[key]/og/route.tsx')
    expect(og).toMatch(/getPublicCard/)
    expect(og).toMatch(/own\.key === key\.toLowerCase\(\) \|\| own\.memberId === key/)
    expect(og).toMatch(/private, no-store/)
  })
  it('a saved signed-out survey is letters + tools only', () => {
    expect(parseLocalQuiz(JSON.stringify({ letters: Array(10).fill('a'), items: [{ label: 'Claude', subscribed: true }], from: 'dev', ch: 'x' }))?.items).toEqual([{ label: 'Claude', subscribed: true }])
    expect(parseLocalQuiz(JSON.stringify({ letters: Array(10).fill('builder') }))).toBe(null)
    expect(scoreLetters(Array(10).fill('a'))?.answers).toHaveLength(10)
  })
})

describe('A156 tools step + one AI list', () => {
  it('tool items: trimmed, de-duplicated, capped; invalid shapes rejected', () => {
    expect(toolItems(null)).toBe(null)
    // A160: 'Claude Max' is Claude on the Max plan, so it folds into Claude; a named plan beats a bare 'paid'
    expect(toolItems([{ label: ' Claude ' }, { label: 'claude', subscribed: true }, { label: 'Claude Max', subscribed: true }])).toEqual([{ label: 'Claude', subscribed: true, plan: 'Max' }])
    expect(toolItems([{ label: 'Cursor', subscribed: true }, { label: 'ChatGPT', plan: 'Plus' }, { label: 'Gemini', plan: 'free' }])).toEqual([{ label: 'Cursor', subscribed: true }, { label: 'ChatGPT', subscribed: true, plan: 'Plus' }, { label: 'Gemini', subscribed: false, plan: 'free' }])
    expect(toolItems([{ label: 'Claude', plan: 3 }])).toBe('invalid')
    expect(toolItems([{ label: '' }])).toBe('invalid')
    expect(toolItems(Array.from({ length: 41 }, (_, i) => ({ label: `x${i}` })))).toBe('invalid')
  })
  it('signup carry-over only adds (subscribed if either side says so)', () => {
    expect(mergeToolItems([{ label: 'Claude', subscribed: false }], [{ label: 'claude', subscribed: true }, { label: 'Cursor', subscribed: false }])).toEqual([{ label: 'Claude', subscribed: true }, { label: 'Cursor', subscribed: false }])
  })
  it('the old use/subscribe shape maps onto the one list (same rule as SQL stack__set)', () => {
    const cur = [{ label: 'Claude', subscribed: false }, { label: 'ChatGPT Pro', subscribed: true }]
    expect(itemsFromLists(cur, ['Claude', 'Gemini'], ['Claude', 'Claude Max'])).toEqual([{ label: 'Claude', subscribed: true }, { label: 'Gemini', subscribed: false }, { label: 'Claude Max', subscribed: true }])
    expect(itemsFromLists(cur, null, ['ChatGPT Plus'])).toEqual([{ label: 'Claude', subscribed: false }, { label: 'ChatGPT Plus', subscribed: true }])
  })
  it('cards parse the new stack and the old ai/subs shape', () => {
    expect(parseCard({ memberId: 'm', key: 'k', stack: [{ label: 'Claude', subscribed: true }] })?.stack).toEqual([{ label: 'Claude', subscribed: true, plan: null }])
    expect(parseCard({ memberId: 'm', key: 'k', stack: [{ label: 'ChatGPT', subscribed: true, plan: 'Plus' }] })?.stack).toEqual([{ label: 'ChatGPT', subscribed: true, plan: 'Plus' }])
    expect(parseCard({ memberId: 'm', key: 'k', ai: ['Claude', 'Grok'], subs: ['claude', 'Claude Max'] })?.stack).toEqual([{ label: 'Claude', subscribed: true }, { label: 'Grok', subscribed: false }, { label: 'Claude Max', subscribed: true }])
  })
  it('agents get the same tools step', () => {
    const q = questionsForAgent()
    expect(q.tools.suggestions.use.length).toBeGreaterThan(5)
    expect(q.tools.answer).toMatch(/subscribed/)
  })
  it('nothing reads a separate subscription group any more', () => {
    for (const f of SRC) expect(read(f), f).not.toMatch(/group="subs"|\['ai', 'subs'|stack\.subs\b|'pe-subs'/)
  })
})

describe('A156 migrations', () => {
  it('0170: private tables, revoked internals, volatile token/session RPCs', () => {
    const sql = read('supabase/migrations/0170_card_quiz_channels.sql')
    expect(sql).toMatch(/revoke all on table public\.card_visits from public, anon, authenticated/)
    for (const fn of ['stack__set(uuid, jsonb, jsonb, boolean)', 'card__owner_json(uuid)']) expect(sql).toContain(`revoke all on function public.${fn} from public, anon, authenticated`)
    for (const fn of ['card_visit', 'card_claim_waitlist', 'profile_stack_set_lists', 'mcp_stack_set']) expect(sql).toMatch(new RegExp(`function public\\.${fn}\\([^)]*\\) returns (jsonb|void)\\nlanguage plpgsql volatile`))
  })
  it('0171: subs folds into ai losslessly with the stricter visibility; subs is no longer allowed', () => {
    const sql = read('supabase/migrations/0171_ai_list_merge.sql')
    expect(sql).toMatch(/subscribed boolean not null default false/)
    expect(sql).toMatch(/array_position\(array\['members', 'friends', 'private'\], r\.eff\) > array_position/)
    expect(sql).toMatch(/check \(grp in \('ai', 'skills'\)\)/)
    expect(sql).toMatch(/revoke all on function public\.stack__set_items\(uuid, jsonb, boolean\) from public, anon, authenticated/)
    expect(sql).toMatch(/revoke all on function public\.profile_stack_items_set\(jsonb\) from public, anon/)
  })
})

describe('A156 mascots and write-ups', () => {
  it('five original cats, one per type, with no separate character names (A157: the type name is the name)', () => {
    for (const f of SRC) expect(read(f), f).not.toMatch(/MASCOT\b|번뜩이|뚝딱이|싹싹이|쑥쑥이|든든이|'Sparky'|'Tinker'|'Swish'|'Steady'/)
    for (const k of ['번뜩이', '뚝딱이', '싹싹이', '쑥쑥이', '든든이']) expect(en[k], k).toBeUndefined()
    // A158: the drawn cats (public/cats) replaced the SVG ones; next/og gets them as PNG data URLs (a158 test)
    expect(read('src/components/card/mascot.tsx')).toMatch(/`\/cats\/\$\{type\}\.\$\{ext\}`/)
  })
  it('every type has the full write-up, in both languages, covering all five types', () => {
    for (const a of ARCHETYPES) {
      const p = ARCHETYPE_PROFILE[a]
      expect(p.strengths.length).toBeGreaterThanOrEqual(4)
      expect(p.blindSpots.length).toBeGreaterThanOrEqual(3)
      expect(p.growth.length).toBeGreaterThanOrEqual(3)
      expect(Object.keys(p.withTypes).sort()).toEqual([...ARCHETYPES].sort())
      for (const k of [p.mind, ...p.strengths, ...p.blindSpots, ...Object.values(p.stages), ...Object.values(p.withTypes), ...p.growth]) expect(en[k], k).toBeTruthy()
    }
    // the write-up is labelled as ours; Boris is quoted only for names, definitions and the stage mix
    const td = read('src/components/card/type-detail.tsx')
    expect(td).toMatch(/이 유형을 더 깊이<\/T> <span className="ptype-ours"><T>AI쓰발 해석/)
    expect(QUESTIONS).toHaveLength(10)
  })
  it('the share text is a plain function server pages can call (not from the client share module)', () => {
    expect(read('src/components/card/share-button.tsx')).not.toMatch(/export function shareText/)
    expect(read('src/app/card/[key]/page.tsx')).toMatch(/from '@\/lib\/card-share-text'/)
  })
  it('share buttons: the four intents with ?ch= links, Kakao falls back without an app key', () => {
    // A162: the sheet behind the one 공유하기 button
    const s = read('src/components/card/share-button.tsx')
    for (const u of ['https://www.threads.net/intent/post', 'https://x.com/intent/post', 'https://www.linkedin.com/sharing/share-offsite/', 'https://www.facebook.com/sharer/sharer.php']) expect(s).toContain(u)
    expect(s).toMatch(/\?ch=\$\{ch\}/)
    expect(s).not.toMatch(/Kakao\.init|kakao_js|developers\.kakao/i)
    expect(s).toMatch(/format=\$\{format\}/)
  })
})
