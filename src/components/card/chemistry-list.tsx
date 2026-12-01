'use client'

import { useState } from 'react'
import Link from 'next/link'
import { UserPlus } from 'lucide-react'
import { T } from '@/i18n/t'
import { useT } from '@/i18n/client'
import { UserAvatar } from '@/components/user-avatar'
import { ARCHETYPE_COPY, cardPath, type Archetype } from '@/lib/archetypes'
import { CHEMISTRY_LABEL, RELATION_LABEL, chemistryRows, type ChemistryPerson } from '@/lib/chemistry'
import { Mascot } from './mascot'

const FIRST = 6

/**
 * A162 (t437u): my connections who have a type (and a public card), with how we get on: 찰떡 / 보완 / 비슷 / 자극
 * and one line why. 잘 맞는 사람 first, about six, then 모두 보기. Nobody yet → invite (owner) or nothing (public).
 */
export function ChemistryList({ me, people, owner, name }: { me: Archetype; people: ChemistryPerson[]; owner: boolean; name?: string }) {
  const t = useT()
  const [all, setAll] = useState(false)
  const rows = chemistryRows(me, people)
  if (!rows.length) {
    if (!owner) return null
    return (
      <div className="pchem-empty">
        <p><T>아직 유형을 공개한 친구가 없어요. 친구가 테스트하고 카드 공개 링크를 켜면 여기에서 궁합을 볼 수 있어요.</T></p>
        <div className="pchem-empty-actions">
          <Link href="/card/test" className="btn btn-secondary btn-sm min-h-[40px] rounded-full"><T>테스트 링크 보내기</T></Link>
          <Link href="/invites" className="btn btn-ghost btn-sm min-h-[40px] rounded-full"><UserPlus className="w-4 h-4" /> <T>친구 초대하기</T></Link>
        </div>
      </div>
    )
  }
  const shown = all ? rows : rows.slice(0, FIRST)
  return (
    <div className="pchem">
      {!owner && name && <p className="pchem-sub"><T s="{name}님과 연결된 사람 중 유형을 공개한 사람이에요." vars={{ name }} /></p>}
      <ul className="pchem-list">
        {shown.map((r) => (
          <li key={r.key}>
            <Link href={cardPath(r.key)} className="pchem-row">
              <span className="pchem-face">
                <UserAvatar id={r.key} name={r.name} avatarUrl={r.avatarUrl} size="sm" />
                <span className="pchem-cat"><Mascot type={r.primary} size={22} /></span>
              </span>
              <span className="pchem-body">
                <span className="pchem-top">
                  <b className="pchem-name">{r.name}</b>
                  <span className={`pchem-label pchem-${r.label}`}>{t(CHEMISTRY_LABEL[r.label])}</span>
                </span>
                <span className="pchem-type">{t(ARCHETYPE_COPY[r.primary].name)} · {t(RELATION_LABEL[r.relation])}</span>
                <span className="pchem-reason">{t(r.reason)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > FIRST && (
        <button type="button" className="text-link pchem-more" onClick={() => setAll(!all)}>
          {all ? <T>접기</T> : <T s="모두 보기 ({n}명)" vars={{ n: String(rows.length) }} />}
        </button>
      )}
    </div>
  )
}
