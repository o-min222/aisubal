import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cleanStackItems } from '@/lib/profile-stack'

// A41: profile stack chips are add/delete only — no per-chip visibility UI.
// A156: a lock an item already has (the AI-list merge keeps the stricter one) survives a save; it can only narrow.
describe('profile stack chips', () => {
  it('keeps an existing stricter lock on save, never adds a looser one', () => {
    expect(cleanStackItems([{ label: 'ChatGPT', visibility: 'private' }, { label: 'Claude', visibility: 'friends' }, { label: 'Grok', visibility: 'members' }, { label: 'X', visibility: 'everyone' }]).map((i) => i.visibility)).toEqual(['private', 'friends', null, null])
  })
  it('carries the 구독 flag', () => {
    expect(cleanStackItems([{ label: 'Claude Max', subscribed: true }, { label: 'Claude' }, { label: 'claude max', subscribed: false }]).map((i) => [i.label, i.subscribed])).toEqual([['Claude Max', true], ['Claude', false]])
  })
  it('chips open no menu; the editor shows an inline delete instead', () => {
    const src = readFileSync('src/components/profile/profile-card-editor.tsx', 'utf8')
    expect(src).toContain('className="pe-chip-x"')
    expect(src).not.toContain("tx('{label} 설정'")
  })
})
