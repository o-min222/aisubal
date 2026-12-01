'use client'

import { useId, useState } from 'react'
import { FREE, PLAN_LABEL, PLAN_MAX, cleanPlan, planOptions } from '@/lib/ai-plans'
import { T } from '@/i18n/t'
import { tx } from '@/i18n/client'

const OTHER = '__other'

/**
 * A160: the optional plan for one AI (Colin, t433u: "활용 중인 AI에 구독중인 요금제를 선택"). Options come from the one
 * registry (ai-plans.ts): 무료, that AI's plans (or 유료 for an AI we don't list), then 기타 (typed). Empty = not said.
 */
export function PlanPicker({ label, plan, onChange, compact }: { label: string; plan: string | null | undefined; onChange: (plan: string | null) => void; compact?: boolean }) {
  const id = useId()
  const options = planOptions(label)
  const known = !plan || options.includes(plan)
  const [typing, setTyping] = useState(!known)
  const [text, setText] = useState(known ? '' : plan ?? '')
  const show = (p: string) => (PLAN_LABEL[p] ? tx(PLAN_LABEL[p]) : p)
  const commitText = () => {
    const p = cleanPlan(text)
    if (p !== (plan ?? null)) onChange(p)
    if (!p) setTyping(false)
  }
  return (
    <span className={`plan-picker${compact ? ' is-compact' : ''}`} data-sort-ignore>
      <label htmlFor={id} className="sr-only"><T s="{label} 요금제" vars={{ label }} /></label>
      <select
        id={id}
        className="plan-select"
        value={typing ? OTHER : plan ?? ''}
        onChange={(e) => {
          const v = e.target.value
          if (v === OTHER) return setTyping(true)
          setTyping(false)
          setText('')
          onChange(v || null)
        }}
      >
        <option value="">{tx('요금제 선택 안 함')}</option>
        {options.map((p) => <option key={p} value={p}>{p === FREE ? tx('무료') : show(p)}</option>)}
        <option value={OTHER}>{tx('기타 (직접 입력)')}</option>
      </select>
      {typing && (
        <input
          className="plan-input"
          value={text}
          maxLength={PLAN_MAX}
          autoFocus={!plan}
          placeholder={tx('요금제 이름')}
          aria-label={tx('{label} 요금제 직접 입력', { label })}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitText() } }}
        />
      )}
    </span>
  )
}

/** chip suffix: 'ChatGPT · Plus' (the plan never truncates; the name gives way first) */
export function PlanText({ plan, t }: { plan: string | null | undefined; t: (s: string) => string }) {
  if (!plan) return null
  return <span className="svc-plan">· {PLAN_LABEL[plan] ? t(PLAN_LABEL[plan]) : plan}</span>
}
