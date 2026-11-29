import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(p, 'utf8')

describe('A115/A150 · view-only image lightbox', () => {
  it('opens from every post card (feed and thread), and deters download', () => {
    const c = read('src/components/timeline/image-lightbox.tsx')
    expect(c).toContain("aria-label={tx('이미지 크게 보기')}")
    expect(c).toContain("aria-label={tx('이미지 보기 닫기')}")
    expect(c).toContain("e.key === 'Escape'")
    expect(c).toContain('draggable={false}')
    expect(c).toContain('onContextMenu={blockMenu}')
    expect(c).not.toMatch(/download/)
    const css = read('src/app/globals.css')
    expect(css).toContain('-webkit-touch-callout: none')
    expect(css).toContain('user-select: none')
    const card = read('src/components/timeline/post-card.tsx')
    expect(card).toContain('ExpandableImage')
    // A150: no opt-in prop any more — a feed card's image opens the viewer too
    expect(card).not.toContain('expandImage')
    expect(card).not.toMatch(/<img\s+src=\{post\.imageUrl\}/)
  })

  it('is an accessible dialog: focus moves in and back, Tab stays, swipe follows, reduced motion respected', () => {
    const c = read('src/components/timeline/image-lightbox.tsx')
    expect(c).toContain('role="dialog"')
    expect(c).toContain('aria-modal="true"')
    expect(c).toContain('closeBtn.current?.focus')
    expect(c).toContain('opener?.focus')
    expect(c).toContain("e.key === 'Tab'")
    expect(c).toContain('pan.y + pull')
    const css = read('src/app/globals.css')
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.img-lb \{ animation: none; \} \.img-lb-img \{ transition: none; \} \}/)
  })
})
