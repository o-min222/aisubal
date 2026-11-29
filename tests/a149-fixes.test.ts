// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isNetworkError } from '@/lib/fetch-json'
import { failureMessage } from '@/components/composer/use-composer'
import en from '@/i18n/dict/en'

describe('A149 fixes: network failures read as a network problem', () => {
  it('recognises each browser\'s fetch network TypeError, nothing else', () => {
    for (const m of ['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'fetch failed', 'Network request failed']) {
      expect(isNetworkError(new TypeError(m)), m).toBe(true)
    }
    expect(isNetworkError(new Error('Failed to fetch'))).toBe(false)
    expect(isNetworkError(new TypeError('x is not a function'))).toBe(false)
    expect(isNetworkError(new DOMException('aborted', 'AbortError'))).toBe(false)
    expect(isNetworkError('Failed to fetch')).toBe(false)
  })

  it('the composer toast never shows the raw fetch error', () => {
    expect(failureMessage(new TypeError('Failed to fetch'), () => 'fallback')).toBe('네트워크 연결을 확인해 주세요.')
    expect(en['네트워크 연결을 확인해 주세요.']).toBe('Check your network connection.')
    expect(failureMessage(new Error('서버가 거절했어요'), () => 'fallback')).toBe('서버가 거절했어요')
    expect(failureMessage(new Error(''), () => 'fallback')).toBe('fallback')
    expect(failureMessage('weird', () => 'fallback')).toBe('fallback')
  })
})

describe('A149 fixes: page structure', () => {
  it('the mobile landing docks the sign-in control above the cue (first screen can sign in)', () => {
    const layout = readFileSync('src/components/landing/landing-layout.tsx', 'utf8')
    expect(layout).toMatch(/className="landing-dock only-narrow">\s*\{quickLogin\}\s*<a href="#login" className="landing-cue">/)
    expect(readFileSync('src/components/landing/signed-out-landing.tsx', 'utf8')).toMatch(/quickLogin=\{quickLogin\}/)
    // the page opens at the logo even when the peek (with room for the dock) is taller than the screen
    expect(readFileSync('src/components/landing/landing-crossfade.tsx', 'utf8')).toMatch(/xf-snap-top/)
    expect(readFileSync('src/app/globals.css', 'utf8')).toMatch(/\.landing\.xfade \.xf-snap-top \{ top: 0; \}/)
  })

  it('mobile peek is tightened (one blurred line, fewer posts on short screens) so the waitlist button clears the dock', () => {
    const css = readFileSync('src/app/globals.css', 'utf8')
    expect(css).toMatch(/\.landing-peek \.peek-blur \{ -webkit-line-clamp: 1;/)
    expect(css).toMatch(/@media \(max-width: 1023px\) and \(max-height: 760px\) \{\s*\.landing-peek \.peek-item:nth-child\(n\+5\) \{ display: none; \}/)
    expect(css).toMatch(/@media \(max-width: 1023px\) and \(max-height: 690px\) \{\s*\.landing-peek \.peek-item:nth-child\(n\+4\) \{ display: none; \}/)
  })

  it('the 404 card sets the localized tab title', () => {
    const card = readFileSync('src/components/not-found-card.tsx', 'utf8')
    expect(card).toMatch(/<DocumentTitle title=\{t\('페이지를 찾을 수 없어요 · AI쓰발'\)\} \/>/)
    expect(en['페이지를 찾을 수 없어요 · AI쓰발']).toBe('Page not found · AI쓰발')
  })

  it('the article gate masks the cut-off text itself', () => {
    const css = readFileSync('src/app/globals.css', 'utf8')
    expect(css).toMatch(/\.article-read-body\.is-truncated \.article-md \{[^}]*mask-image: linear-gradient/)
  })
})
