import { describe, expect, it } from 'vitest'

describe('t463u agent docs', () => {
  it('skill.md and llms.txt: URL-only for Grok Bot/OAuth, the owner rotates, no 최신화', async () => {
    const { skillMarkdown } = await import('@/lib/skill-md')
    const { llmsTxt } = await import('@/lib/llms-txt')
    const skill = skillMarkdown('https://x.test')
    expect(skill).toMatch(/Grok Bot \/ any OAuth client: add the connector with the URL only/)
    expect(skill).toMatch(/you can't rotate it yourself/)
    const llms = llmsTxt('https://x.test')
    expect(llms).toMatch(/Grok Bot and other OAuth clients: add the URL only/)
    expect(llms).toMatch(/don't use 최신화/)
  })
})
