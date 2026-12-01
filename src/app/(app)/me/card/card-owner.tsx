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
import { ShareButton } from '@/components/card/share-button'
import { ChemistryList } from '@/components/card/chemistry-list'
import { shareText } from '@/lib/card-share-text'
import { TypeDetail } from '@/components/card/type-detail'
import { ARCHETYPE_COPY, type CardChannel } from '@/lib/archetypes'
import { AgentBreakdown, AgentDiagnose, DiagnosisDraft } from '@/components/card/agent-diagnose'
import type { AiListItem } from '@/lib/data/profile-stack'
import type { CardSettings, OwnerCard } from '@/lib/data/cards'

const CHANNEL_LABEL: Record<CardChannel, string> = {
  threads: 'Threads', x: 'X', linkedin: 'LinkedIn', facebook: 'Facebook', kakao: msg('카카오톡'), copy: msg('링크 복사'), native: msg('공유 시트'), image: msg('이미지'), direct: msg('직접 방문'),
}

type ToggleKey = 'isPublic' | 'agentTest' | 'showEvidence'
// A162 (t440u): the AI list and its plans are always on the card, so their switches are gone
const TOGGLES: { key: ToggleKey; label: string; hint: string }[] = [
  { key: 'isPublic', label: msg('공개 링크 켜기'), hint: msg('켜면 링크를 받은 누구나(로그인하지 않아도) 이 카드를 볼 수 있어요. 이메일은 절대 보이지 않아요.') },
  { key: 'showEvidence', label: msg('진단 근거를 공개 카드에 보여 주기'), hint: msg('에이전트 평가가 들어간 유형일 때, 에이전트가 요약한 근거를 공개 카드에도 보여 줘요. 끄면 나만 봐요.') },
  // t434u: the old 'agent answers the survey' switch stays only for members who turned it on, so they can turn it off
  { key: 'agentTest', label: msg('에이전트가 설문 답을 제출하는 예전 방식 허용'), hint: msg('예전 방식이에요. 지금은 에이전트가 지금까지의 대화와 AI 활용 방식을 돌아보고 유형 평가를 도와줘요. 끄면 에이전트가 설문 답을 제출할 수 없어요.') },
]

/**
 * A162 (t439u): /me/card leads with the result and one 공유하기 button; agents, chemistry, the type write-up and the
 * card settings/stats sit below in compact, collapsible sections.
 */
export function CardOwner({ initial, saved, aiList }: { initial: OwnerCard; saved: boolean; aiList: AiListItem[] }) {
  const t = useT()
  const [card, setCard] = useState(initial)
  const [busy, setBusy] = useState<keyof CardSettings | null>(null)

  const patch = async (body: Partial<CardSettings>, key: keyof CardSettings) => {
    setBusy(key)
    const res = await fetch('/api/card/settings', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = res?.ok ? ((await res.json().catch(() => null)) as { card?: OwnerCard } | null) : null
    setBusy(null)
    if (d?.card) setCard(d.card)
    else toast.error(tn('저장하지 못했어요. 잠시 후 다시 시도해 주세요.'))
    return Boolean(d?.card)
  }

  const a = card.archetype
  // the preview is what visitors see: evidence only when it is shown publicly
  const preview = a && !card.settings.showEvidence
    ? { ...card, archetype: { ...a, evidence: null, agents: a.agents.map((g) => ({ ...g, evidence: null })) } }
    : card
  const text = shareText(t, { mine: true, name: card.name ?? t('AI쓰발 멤버'), type: a ? t(ARCHETYPE_COPY[a.primary].name) : null })
  const nAgents = a?.agents.length ?? 0

  return (
    <div className="pcard-owner pres-page">
      {saved && a && <p className="pcard-saved"><Sparkles className="w-4 h-4" /> <T s="{type} 결과를 카드에 담았어요" vars={{ type: t(ARCHETYPE_COPY[a.primary].name) }} /></p>}
      {card.diagnosis && <DiagnosisDraft key={card.diagnosis.createdAt} draft={card.diagnosis} aiList={aiList} hasResult={Boolean(a)} onDone={setCard} />}

      <ProfileCard
        card={preview}
        action={a ? (
          <ShareButton cardKey={card.key} text={text} linkOn={card.settings.isPublic} own onEnablePublic={() => patch({ isPublic: true }, 'isPublic')} />
        ) : (
          <Link href="/card/test" className="btn btn-primary min-h-[48px] rounded-full w-full justify-center"><Sparkles className="w-4 h-4" /> <T>유형 테스트하기</T></Link>
        )}
      />
      <div className="pcard-owner-links">
        {a && <Link href="/card/test" className="text-link"><T>테스트 다시 하기</T></Link>}
        <Link href="/members/me?edit=1#stack" className="text-link"><Pencil className="w-3.5 h-3.5" /> <T>쓰는 AI 편집</T></Link>
      </div>

      <div className="pres-sections">
        {a && (
          <details className="pres-sec" open>
            <summary><T>잘 맞는 사람</T>{card.chemistry.length > 0 && <small>{card.chemistry.length}</small>}</summary>
            <ChemistryList me={a.primary} people={card.chemistry} owner />
          </details>
        )}

        <details className="pres-sec" open={Boolean(card.request) || undefined}>
          <summary>
            <T>에이전트 평가</T>
            <small>{nAgents > 0 ? <T s="{n}개 반영" vars={{ n: String(nAgents) }} /> : <T>설문만 반영</T>}</small>
          </summary>
          {a && nAgents > 0 && <AgentBreakdown archetype={a} onCard={setCard} />}
          {!card.diagnosis && (
            <AgentDiagnose key={card.request?.requestedAt ?? 'none'} signedIn compact agents={card.agents} request={card.request} hasAi={nAgents > 0} onCard={setCard} />
          )}
        </details>

        {a && (
          <details className="pres-sec">
            <summary><T s="{type} 자세히" vars={{ type: t(ARCHETYPE_COPY[a.primary].name) }} /></summary>
            <TypeDetail type={a.primary} secondary={a.secondary} />
          </details>
        )}

        <details className="pres-sec">
          <summary><T>공개 설정 · 공유 반응</T><small>{card.settings.isPublic ? <T>공개 중</T> : <T>나만 보기</T>}</small></summary>
          <ul className="pcard-settings-list">
            {TOGGLES.filter((x) => x.key !== 'agentTest' || card.settings.agentTest).map((x) => (
              <li key={x.key}>
                <div className="pcard-toggle">
                  <span>
                    <b>{t(x.label)}</b>
                    <small>{t(x.hint)}</small>
                  </span>
                  <ToggleSwitch checked={card.settings[x.key]} label={t(x.label)} disabled={busy !== null} onChange={() => void patch({ [x.key]: !card.settings[x.key] }, x.key)} />
                </div>
              </li>
            ))}
          </ul>
          <p className="pcard-private"><T>카드의 AI와 요금제는 프로필의 &lsquo;활용하는 AI&rsquo; 목록 그대로예요. 프로필에서 고치면 카드도 바뀌어요.</T></p>
          {card.settings.isPublic && <p className="pcard-referrals"><T s="내 카드로 대기 명단에 올린 사람 {n}명" vars={{ n: String(card.referrals) }} /></p>}
          {/* A158: a private card collects no visits, so say why it is empty and keep what was counted while it was public */}
          <div className="pcard-channels">
            <h3 className="pcard-label"><T>공유 채널별 반응</T> <small><T>최근 90일</T></small></h3>
            {!card.settings.isPublic && <p className="pcard-private pcard-channels-off"><T>공개 링크가 꺼져 있어서 지금은 방문이 모이지 않아요. 공개 링크를 켜고 공유하면 채널별로 모여요.</T></p>}
            {card.channels.length === 0 ? (
              card.settings.isPublic && <p className="pcard-private"><T>아직 방문이 없어요. 공유하기 버튼으로 공유하면 채널별로 모여요.</T></p>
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
          </div>
        </details>
      </div>
    </div>
  )
}
