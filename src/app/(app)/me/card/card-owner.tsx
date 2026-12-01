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
import { shareText } from '@/lib/card-share-text'
import { TypeDetail } from '@/components/card/type-detail'
import { ARCHETYPE_COPY, type CardChannel } from '@/lib/archetypes'
import { AgentDiagnose, DiagnosisDraft } from '@/components/card/agent-diagnose'
import type { AiListItem } from '@/lib/data/profile-stack'
import type { CardSettings, OwnerCard } from '@/lib/data/cards'

const CHANNEL_LABEL: Record<CardChannel, string> = {
  threads: 'Threads', x: 'X', linkedin: 'LinkedIn', facebook: 'Facebook', kakao: msg('카카오톡'), copy: msg('링크 복사'), native: msg('공유 시트'), image: msg('이미지'), direct: msg('직접 방문'),
}

const TOGGLES: { key: keyof CardSettings; label: string; hint: string }[] = [
  { key: 'isPublic', label: msg('공개 링크 켜기'), hint: msg('켜면 링크를 받은 누구나(로그인하지 않아도) 이 카드를 볼 수 있어요. 이메일은 절대 보이지 않아요.') },
  { key: 'showAi', label: msg('활용하는 AI 보여 주기'), hint: msg('프로필에서 모든 멤버에게 공개한 항목만 카드에 나와요.') },
  { key: 'showSubs', label: msg('구독 표시 보여 주기'), hint: msg('끄면 카드에서 ‘구독’ 표시를 숨겨요. AI 목록을 꺼도 켜 두면 구독 중인 것만 보여요.') },
  { key: 'agentTest', label: msg('내 에이전트가 테스트를 대신 할 수 있게'), hint: msg('켜면 연결한 에이전트가 MCP로 내 유형 테스트 답을 제출할 수 있어요. 에이전트 진단은 이 설정 없이도 보낼 수 있지만, 내가 확정해야 반영돼요.') },
  { key: 'showEvidence', label: msg('진단 근거를 공개 카드에 보여 주기'), hint: msg('에이전트 진단으로 정한 유형일 때, 에이전트가 요약한 근거를 공개 카드에도 보여 줘요. 끄면 나만 봐요.') },
]

export function CardOwner({ initial, saved, aiList }: { initial: OwnerCard; saved: boolean; aiList: AiListItem[] }) {
  const t = useT()
  const [card, setCard] = useState(initial)
  const [busy, setBusy] = useState<keyof CardSettings | null>(null)

  const toggle = async (key: keyof CardSettings) => {
    setBusy(key)
    const res = await fetch('/api/card/settings', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ [key]: !card.settings[key] }) }).catch(() => null)
    const d = res?.ok ? ((await res.json().catch(() => null)) as { card?: OwnerCard } | null) : null
    setBusy(null)
    if (d?.card) setCard(d.card)
    else toast.error(tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
  }

  const a = card.archetype
  // the preview is what visitors see: evidence only when it is shown publicly
  const preview = a && !card.settings.showEvidence ? { ...card, archetype: { ...a, evidence: null } } : card
  const diag = a?.source === 'diagnosis' ? a : null
  const text = shareText(t, { mine: true, name: card.name ?? t('AI쓰발 멤버'), type: a ? t(ARCHETYPE_COPY[a.primary].name) : null })

  return (
    <div className="pcard-owner">
      {saved && a && <p className="pcard-saved"><Sparkles className="w-4 h-4" /> <T s="{type} 결과를 카드에 담았어요" vars={{ type: t(ARCHETYPE_COPY[a.primary].name) }} /></p>}
      <div className="pcard-owner-grid">
        <div className="pcard-owner-preview">
          <ProfileCard card={preview} />
          <p className="pcard-private"><T>카드의 AI는 프로필의 &lsquo;활용하는 AI&rsquo; 목록 그대로예요. 구독 표시도 거기서 켜고 꺼요. 프로필에서 고치면 카드도 바뀌어요.</T></p>
          {!card.settings.isPublic && <p className="pcard-private"><T>공개 링크를 켜면 SNS로 공유할 수 있어요. 이미지는 지금도 저장할 수 있어요.</T></p>}
          <CardShare cardKey={card.key} text={text} linkOn={card.settings.isPublic} own />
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
          {card.diagnosis && <DiagnosisDraft key={card.diagnosis.createdAt} draft={card.diagnosis} aiList={aiList} hasResult={Boolean(a)} onDone={setCard} />}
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
          {card.settings.isPublic && (
            <section className="card pcard-settings pcard-channels">
              <h2 className="pcard-label"><T>공유 채널별 반응</T> <small><T>최근 90일</T></small></h2>
              {card.channels.length === 0 ? (
                <p className="pcard-private"><T>아직 방문이 없어요. 위 버튼으로 공유하면 채널별로 모여요.</T></p>
              ) : (
                <table>
                  <thead><tr><th scope="col"><T>채널</T></th><th scope="col"><T>방문</T></th><th scope="col"><T>대기 명단</T></th></tr></thead>
                  <tbody>
                    {card.channels.map((c) => (
                      <tr key={c.channel}><th scope="row">{t(CHANNEL_LABEL[c.channel])}</th><td>{c.visits.toLocaleString('en-US')}</td><td>{c.signups.toLocaleString('en-US')}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="pcard-private"><T>방문은 내 카드 링크가 열린 횟수예요(나와 미리보기 봇은 빼요). 누가 봤는지는 남기지 않아요.</T></p>
            </section>
          )}
          {diag && diag.evidence && diag.evidence.length > 0 && (
            <section className="card pcard-settings">
              <h2 className="pcard-label"><T s="{agent}의 진단 근거" vars={{ agent: diag.agentName ?? 'Agent' }} /> <small>{card.settings.showEvidence ? <T>공개 카드에도 보여요</T> : <T>나만 보여요</T>}</small></h2>
              <ul className="pdraft-evidence">{diag.evidence.map((e) => <li key={e}>{e}</li>)}</ul>
            </section>
          )}
          {!card.diagnosis && <section className="card pcard-settings"><AgentDiagnose signedIn compact /></section>}
          {a && <TypeDetail type={a.primary} secondary={a.secondary} />}
          {!a && <p className="pcard-private"><T>유형 테스트를 하면 캐릭터와 성향 차트, 자세한 해석이 카드에 담겨요.</T></p>}
        </div>
      </div>
    </div>
  )
}
