'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Pencil, Sparkles } from 'lucide-react'
import { T } from '@/i18n/t'
import { msg } from '@/i18n/translate'
import { tn, useT } from '@/i18n/client'
import { ToggleSwitch } from '@/components/ui/toggle-switch'
import { ProfileCard } from '@/components/card/profile-card'
import { CardShare } from '@/components/card/card-share'
import { TypeDetail } from '@/components/card/type-detail'
import { ARCHETYPE_COPY, LOCAL_RESULT_KEY, scoreAnswers, type Archetype } from '@/lib/archetypes'
import { useLocalAnswers } from '@/components/card/archetype-test'
import type { CardSettings, OwnerCard } from '@/lib/data/cards'

const TOGGLES: { key: keyof CardSettings; label: string; hint: string }[] = [
  { key: 'isPublic', label: msg('공개 링크 켜기'), hint: msg('켜면 링크를 받은 누구나(로그인하지 않아도) 이 카드를 볼 수 있어요. 이메일은 절대 보이지 않아요.') },
  { key: 'showAi', label: msg('활용하는 AI 보여 주기'), hint: msg('프로필에서 모든 멤버에게 공개한 항목만 카드에 나와요.') },
  { key: 'showSubs', label: msg('구독 중인 서비스 보여 주기'), hint: msg('프로필에서 모든 멤버에게 공개한 항목만 카드에 나와요.') },
  { key: 'agentTest', label: msg('내 에이전트가 테스트를 대신 할 수 있게'), hint: msg('켜면 연결한 에이전트가 MCP로 내 유형 테스트 답을 제출할 수 있어요.') },
]

export function CardOwner({ initial, saved }: { initial: OwnerCard; saved: boolean }) {
  const t = useT()
  const [card, setCard] = useState(initial)
  const [busy, setBusy] = useState<keyof CardSettings | null>(null)

  // a result from before they joined (taken signed-out in this browser)
  const stored = useLocalAnswers()
  const [dismissed, setDismissed] = useState(false)
  const local: Archetype[] | null = dismissed ? null : stored
  const importLocal = async () => {
    if (!local) return
    const res = await fetch('/api/card/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ answers: local }) }).catch(() => null)
    const d = res?.ok ? ((await res.json().catch(() => null)) as { card?: OwnerCard } | null) : null
    if (!d?.card) return void toast.error(tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    setCard(d.card)
    setDismissed(true)
    try {
      localStorage.removeItem(LOCAL_RESULT_KEY)
    } catch {
      /* ignore */
    }
  }

  const toggle = async (key: keyof CardSettings) => {
    setBusy(key)
    const res = await fetch('/api/card/settings', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [key]: !card.settings[key] }) }).catch(() => null)
    const d = res?.ok ? ((await res.json().catch(() => null)) as { card?: OwnerCard } | null) : null
    setBusy(null)
    if (d?.card) setCard(d.card)
    else toast.error(tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
  }

  const a = card.archetype
  const teaser = a ? t('{name}님은 {type}. 나는 어떤 유형일까?', { name: card.name ?? t('AI쓰발 멤버'), type: t(ARCHETYPE_COPY[a.primary].name) }) : t('{name}님의 AI 프로필 카드', { name: card.name ?? t('AI쓰발 멤버') })

  return (
    <div className="pcard-owner">
      {saved && a && <p className="pcard-saved"><Sparkles className="w-4 h-4" /> <T s="{type} 결과를 카드에 담았어요" vars={{ type: t(ARCHETYPE_COPY[a.primary].name) }} /></p>}
      {local && !card.archetype && (
        <p className="pcard-saved">
          <Sparkles className="w-4 h-4" /> <T s="이 브라우저에 저장된 결과가 있어요: {type}" vars={{ type: t(ARCHETYPE_COPY[scoreAnswers(local)!.primary].name) }} />
          <button type="button" className="btn btn-primary btn-sm min-h-[36px] rounded-full ml-auto" onClick={() => void importLocal()}><T>카드로 가져오기</T></button>
        </p>
      )}
      <div className="pcard-owner-grid">
        <div className="pcard-owner-preview">
          <ProfileCard card={card} />
          <p className="pcard-private"><T>카드의 AI는 프로필의 &lsquo;활용하는 AI&rsquo;·&lsquo;구독 중인 서비스&rsquo; 목록 그대로예요. 프로필에서 고치면 카드도 바뀌어요.</T></p>
          {card.settings.isPublic ? (
            <CardShare cardKey={card.key} teaser={teaser} />
          ) : (
            <p className="pcard-private"><T>공개 링크를 켜면 공유할 수 있어요.</T></p>
          )}
          <div className="pcard-owner-links">
            <Link href="/card/test" className="btn btn-secondary btn-sm min-h-[40px] rounded-full">
              <Sparkles className="w-4 h-4" /> {a ? t('테스트 다시 하기') : t('유형 테스트하기')}
            </Link>
            <Link href="/members/me?edit=1#stack" className="btn btn-secondary btn-sm min-h-[40px] rounded-full">
              <Pencil className="w-4 h-4" /> <T>AI 스택 편집</T>
            </Link>
          </div>
        </div>
        <div className="pcard-owner-side">
          <section className="card pcard-settings">
            <h2 className="pcard-label"><T>카드 설정</T></h2>
            <ul>
              {TOGGLES.map((x) => (
                <li key={x.key}>
                  <div className="pcard-toggle">
                    <span>
                      <b>{t(x.label)}</b>
                      <small>{t(x.hint)}</small>
                    </span>
                    <ToggleSwitch checked={card.settings[x.key]} label={t(x.label)} disabled={busy !== null} onChange={() => void toggle(x.key)} />
                  </div>
                </li>
              ))}
            </ul>
            {card.settings.isPublic && <p className="pcard-referrals"><T s="내 카드로 대기 명단에 올린 사람 {n}명" vars={{ n: String(card.referrals) }} /></p>}
          </section>
          {a && <TypeDetail type={a.primary} secondary={a.secondary} />}
        </div>
      </div>
    </div>
  )
}
