import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import { visit } from 'unist-util-visit'
import { remarkPlugins } from '@/lib/markdown-plugins'
import { articleOgTeaser, articlePlainText } from '@/lib/article-rules'
import { skillMarkdown } from '@/lib/skill-md'

function render(src: string) {
  const tree = unified().use(remarkParse).use(remarkPlugins).parse(src)
  let text = ''
  let strong = 0
  visit(tree, (n: { type: string; value?: string }) => {
    if ((n.type === 'text' || n.type === 'inlineCode' || n.type === 'code') && n.value) text += n.value
    if (n.type === 'strong') strong += 1
  })
  return { text, strong, leftover: (text.match(/\*\*/g) || []).length }
}

describe('t464u CJK-friendly article markdown', () => {
  it('renders Korean bold when the closing ** sits against a letter or quote', () => {
    const cases: [string, string][] = [
      ['**강조**다', '강조다'],
      ['이것은 **강조**입니다', '이것은 강조입니다'],
      ['**"이 용도에 맞게 충분히"**라는 점이에요.', '"이 용도에 맞게 충분히"라는 점이에요.'],
      ['**"누가, 무엇을, 어떤 기준으로 결정하고, 그 근거를 남기는가"**를 정하는 일', '"누가, 무엇을, 어떤 기준으로 결정하고, 그 근거를 남기는가"를 정하는 일'],
      ['**「인용」**은', '「인용」은'],
      ['**“인용”**은', '“인용”은'],
      ['**‘인용’**은', '‘인용’은'],
      ["제31조는 **'내부 업무'**만", "제31조는 '내부 업무'만"],
      ['**볼드.**다', '볼드.다'],
      ['라고 **말했다.**그리고', '라고 말했다.그리고'],
      ['**특정 업무 하나를, 믿을 만한 데이터로, 안전하게, 반복해서 출시·운영할 수 있는 상태**를 말해요.', '특정 업무 하나를, 믿을 만한 데이터로, 안전하게, 반복해서 출시·운영할 수 있는 상태를 말해요.'],
      ['Gartner도 AI용 요소를 **점진적으로** 더하라고 권해요.', 'Gartner도 AI용 요소를 점진적으로 더하라고 권해요.'],
    ]
    for (const [src, plain] of cases) {
      const got = render(src)
      expect(got.leftover, src).toBe(0)
      expect(got.strong, src).toBeGreaterThanOrEqual(1)
      expect(got.text, src).toBe(plain)
    }
  })

  it('leaves ** inside inline code and fenced blocks alone', () => {
    expect(render('코드는 `**그대로**` 남겨요.').text).toBe('코드는 **그대로** 남겨요.')
    expect(render('코드는 `**그대로**` 남겨요.').strong).toBe(0)
    const fence = render('```\n**코드블록**다\n```')
    expect(fence.text).toContain('**코드블록**다')
    expect(fence.strong).toBe(0)
  })

  it('strips markdown markers on plain-text and OG surfaces', () => {
    const src = '핵심은 **"이 용도에 맞게 충분히"**라는 점이에요. 더 긴 이야기는 본문에서.'
    expect(articlePlainText(src)).toBe('핵심은 "이 용도에 맞게 충분히"라는 점이에요. 더 긴 이야기는 본문에서.')
    expect(articlePlainText(src)).not.toContain('*')
    const og = articleOgTeaser({ body: src })
    expect(og).toContain('핵심은 "이 용도에 맞게 충분히"라는 점이에요')
    expect(articleOgTeaser({ body: src }) ?? '').not.toContain('*')
  })

  it('both article and shared markdown bodies use the CJK-friendly plugin list', () => {
    const article = readFileSync('src/components/articles/article-markdown.tsx', 'utf8')
    const shared = readFileSync('src/components/markdown-body.tsx', 'utf8')
    for (const src of [article, shared]) {
      expect(src).toContain("from '@/lib/markdown-plugins'")
      expect(src).toContain('remarkPlugins={remarkPlugins}')
      expect(src).not.toContain('remarkGfm')
    }
    const lib = readFileSync('src/lib/markdown-plugins.ts', 'utf8')
    expect(lib).toContain('remark-cjk-friendly')
    expect(lib).toContain('remark-gfm')
  })

  it('skill.md tells agents the article body is markdown and Korean bold works', () => {
    const md = skillMarkdown('https://aisubal.vercel.app')
    expect(md).toMatch(/GitHub-flavored markdown/)
    expect(md).toMatch(/\*\*bold\*\*/)
    expect(md).toMatch(/quotation marks/)
  })
})
