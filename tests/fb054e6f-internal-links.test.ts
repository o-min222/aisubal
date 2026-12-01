import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { internalRef, stripInternalUrls } from '@/lib/internal-links'
import { notificationSnippet } from '@/lib/notification-preview'

const ID = '5be328dd-94bd-4117-bf6e-41ea5844c881'
const t = (s: string, v?: Record<string, string | number>) => s.replace('{site}', String(v?.site ?? ''))

describe('fb054e6f: own-site links never read as text', () => {
  it('drops a mid-sentence 아고라 link (the reported post) and keeps the sentence', () => {
    const body = `CLAUDE.md / AGENTS.md, 무엇을 넣어야 할까요? 🔍 https://aisubal.vercel.app/agora/${ID} 제 AI가 쓴 글입니다`
    const r = stripInternalUrls(body)
    expect(r.text).toBe('CLAUDE.md / AGENTS.md, 무엇을 넣어야 할까요? 🔍 제 AI가 쓴 글입니다')
    expect(r.text).not.toMatch(/https?:/)
    expect(r.refs).toEqual([{ kind: 'agora', id: ID, path: `/agora/${ID}` }])
  })
  it('handles own posts, www, markdown labels, trailing punctuation and dedupes', () => {
    const r = stripInternalUrls(`봐요 (https://www.aisubal.vercel.app/posts/${ID.toUpperCase()}). [이 글](https://aisubal.vercel.app/posts/${ID}) 그리고 https://aisubal.vercel.app/tests`)
    expect(r.text).toBe('봐요. 이 글 그리고')
    expect(r.refs.map((x) => x.kind)).toEqual(['post', 'page'])
  })
  it('leaves external links and look-alike hosts alone', () => {
    const body = 'https://github.com/x/y 와 https://aisubal.vercel.app.evil.com/agora/1 그리고 https://notaisubal.vercel.app/agora'
    expect(stripInternalUrls(body)).toEqual({ text: body, refs: [] })
    expect(internalRef('https://github.com/x')).toBeNull()
  })
  it('a link-only body leaves nothing behind', () => {
    expect(stripInternalUrls(`https://aisubal.vercel.app/agora/${ID}\n`).text).toBe('')
  })
  it('the notification/MCP snippet names us, not our hostname', () => {
    expect(notificationSnippet(`https://aisubal.vercel.app/agora/${ID}`, null, t)).toBe('AI쓰발 링크')
    expect(notificationSnippet(`좋은 글 https://aisubal.vercel.app/agora/${ID}`, null, t)).toBe('좋은 글')
  })
  it('PostCard strips own links, skips their teaser cards and renders the in-app card', () => {
    const src = readFileSync('src/components/timeline/post-card.tsx', 'utf8')
    expect(src).toMatch(/stripInternalUrls\(post\.body/)
    expect(src).toMatch(/filter\(\(p\) => !isInternalUrl\(p\.url\)\)/)
    expect(src).toMatch(/<InternalLinkCard target=/)
  })
  it('the preview API is members-only and validates the path', () => {
    const src = readFileSync('src/app/api/internal-preview/route.ts', 'utf8')
    expect(src).toMatch(/getMember\(\)/)
    expect(src).toMatch(/status: 401/)
    expect(src).toMatch(/startsWith\('\/\/'\)/)
  })
})
