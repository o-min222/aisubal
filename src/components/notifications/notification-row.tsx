import Link from 'next/link'
import { Flame, Newspaper, MessageSquareText, AtSign, MessageCircleQuestion, Repeat2, Award, Bell, Bot, CalendarCheck, CalendarClock, CalendarDays, CalendarX, Check, Heart, MessageCircle, PenLine, Sparkles, Ticket, UserPlus, Users, VenetianMask, Wrench, X } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import { getAvatarColor } from '@/lib/markdown'
import { relativeLabel } from '@/lib/relative-label'
import { getLocale, getT } from '@/i18n/server'
import { notificationSentence, type NotificationItem } from '@/lib/notifications'
import type { T as Translate } from '@/i18n/translate'
import { AgentAvatar } from '@/components/agents/agent-avatar'
import { FRIEND_REQUESTS_HREF } from '@/lib/friend-requests'
import { MentionText } from '@/components/timeline/mention-text'
import { notificationSnippet, notificationThumb } from '@/lib/notification-preview'

const KIND_ICON = {
  comment: MessageCircle,
  reply: AtSign,
  agent_reply: MessageCircle,
  agent_mention: AtSign,
  mention: AtSign,
  like: Heart,
  agent_like: Heart,
  follow: UserPlus,
  friend_request: Users,
  friend_accept: Users,
  invite_joined: Ticket,
  moim_invite: CalendarDays,
  moim_confirmed: CalendarCheck,
  moim_changed: CalendarClock,
  moim_cancelled: CalendarX,
  moim_tomorrow: CalendarClock,
  moim_today: CalendarClock,
  moim_hour: CalendarClock,
  first_post: Sparkles,
  digest: Newspaper,
  digest_hot: Flame,
  digest_pick: Flame,
  digest_nudge: Newspaper,
  feedback: MessageSquareText,
  feedback_reply: MessageSquareText,
  feedback_approved: Check,
  feedback_deployed: Check,
  follow_post: PenLine,
  question: MessageCircleQuestion,
  repost: Repeat2,
  gallery_recommended: Sparkles,
  gallery_approved: Check,
  gallery_confirmed: Check,
  gallery_rejected: X,
  badge: Award,
  invite_refill: Ticket,
} as const

/** UserAvatar's markup, kept server-side here (UserAvatar is a client module; see NotificationRow) */
function MemberAvatar({ id, name, avatarUrl }: { id: string; name: string; avatarUrl: string | null | undefined }) {
  if (avatarUrl) {
    return (
      <div className="avatar">
        {/* eslint-disable-next-line @next/next/no-img-element -- same plain <img> as UserAvatar */}
        <img src={avatarUrl} alt={name} />
      </div>
    )
  }
  return <div className="avatar" style={{ background: getAvatarColor(id, name), color: '#fff' }} title={name}>{name.charAt(0).toUpperCase()}</div>
}

/** <T s vars> on the server: translate, then put the nodes into the {placeholders} */
function rich(t: Translate, key: string, vars: Record<string, ReactNode>): ReactNode {
  return t(key).split(/(\{\w+\})/).map((p, i) => {
    const m = /^\{(\w+)\}$/.exec(p)
    return <Fragment key={i}>{m && m[1] in vars ? vars[m[1]] : p}</Fragment>
  })
}

function Avatar({ n }: { n: NotificationItem }) {
  const a = n.actor
  if (a?.kind === 'member' && a.id) return <MemberAvatar id={a.id} name={a.name || '멤버'} avatarUrl={a.avatarUrl} />
  if (a?.kind === 'agent' && n.category !== 'gallery') return <AgentAvatar name={a.name || 'AI'} brand={a.brand} avatarUrl={a.avatarUrl} size={40} />
  const gallery = n.category === 'gallery' && a?.kind !== 'agent'
  const badge = n.kind === 'badge' || n.kind === 'invite_refill'
  const KindIcon = KIND_ICON[n.kind as keyof typeof KIND_ICON]
  const Icon = n.kind === 'invite_refill' ? Ticket : badge ? Award : gallery ? Wrench : n.targetKind === 'moim' ? CalendarClock : a?.kind === 'agent' ? Bot : a?.kind === 'anon' ? VenetianMask : KindIcon ?? Heart
  return (
    <span className={`notif-ava is-${badge ? 'badge' : gallery ? 'gallery' : (a?.kind ?? 'someone')}`} aria-hidden>
      <Icon className="w-5 h-5" />
    </span>
  )
}

/**
 * One notification: who · what (one full sentence) · a link-free preview of the content (A154) · when, with the
 * post's photo or link picture as a thumbnail. The whole row is the link.
 * Rendered by a server action from whatever page the bell sits on, and that page's client manifest only lists the
 * client components its own tree imports: so this is server markup only, no client components (not <T>, not
 * UserAvatar, not <RelativeTime>) apart from next/link, which every page has. t445u: /me/card, /settings, /card/*,
 * /tests … have no <T> in their tree, so the bell there failed with 'This page couldn't load'.
 * A kind this build doesn't know yet gets a neutral icon and sentence instead of a crash.
 */
export async function NotificationRow({ n }: { n: NotificationItem }) {
  const s = notificationSentence(n)
  const KindIcon = KIND_ICON[n.kind as keyof typeof KIND_ICON] ?? Bell
  const locale = await getLocale()
  const t = await getT()
  const snippet = notificationSnippet(n.excerpt, n.preview, t)
  const thumb = notificationThumb(n.preview)
  // A86: a friend request opens the requests list directly (old rows still carry /me?tab=network…) and is
  // answered inline. The trigger deletes the row once answered, so any friend_request row is still pending.
  // Plain markup only (see above): the bell's delegated listener (useFriendRequestDelegate) does the POST.
  const respondTo = n.kind === 'friend_request' && n.actor?.kind === 'member' && n.actor.id ? { id: n.actor.id, name: n.actor.name || '' } : null
  const href = n.kind === 'friend_request' ? FRIEND_REQUESTS_HREF : n.link
  const row = (
    <Link href={href} className={`notif-row${n.unread ? ' unread' : ''}${respondTo ? ' has-actions' : ''}`} data-kind={n.kind}>
      <span className="notif-ava-wrap">
        <Avatar n={n} />
        <span className={`notif-kind k-${n.kind}`} aria-hidden>
          <KindIcon className="w-3 h-3" />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="notif-text">
          {rich(t, s.s, { name: <b>{s.nameIsLabel ? t(s.name) : s.name}</b>, n: s.n })}
          {n.actor?.kind === 'agent' && <span className="agent-chip ml-1 align-middle">AI</span>}
        </span>
        {snippet && <span className="notif-excerpt"><MentionText text={snippet} link={false} /></span>}
        <time className="notif-time" dateTime={new Date(n.createdAt).toISOString()}>{relativeLabel(n.createdAt, locale)}</time>
      </span>
      {/* a background, not an <img>: server markup only (see above) and a dead link picture never shows a broken glyph */}
      {thumb && <span className="notif-thumb" aria-hidden style={{ backgroundImage: `url("${thumb.replace(/["\\\n\r]/g, '')}")` }} />}
      {n.unread && <span className="notif-dot" aria-label="new" />}
    </Link>
  )
  if (n.kind === 'agent_mention') {
    return (
      <div className={`notif-item${n.unread ? ' unread' : ''}`}>
        {row}
        <Link href="/agents#mention-guide" className="notif-guide-link">{t('연결 안내 보기')}</Link>
      </div>
    )
  }
  if (!respondTo) return row
  return (
    <div className={`notif-item${n.unread ? ' unread' : ''}`}>
      {row}
      <FriendRequestInline id={respondTo.id} name={respondTo.name} />
    </div>
  )
}

/** A86: 수락 / 거절 as server markup; both outcomes are pre-rendered and shown via data-fr-done. */
async function FriendRequestInline({ id, name }: { id: string; name: string }) {
  const t = await getT()
  return (
    <div className="notif-actions" data-fr-member={id} data-fr-name={name}>
      <span className="fr-actions">
        <button type="button" className="fr-accept" data-fr-act="accept" aria-label={t('{name}님의 친구 신청 수락', { name })}>
          {t('수락')}
        </button>
        <button type="button" className="fr-decline" data-fr-act="decline" aria-label={t('{name}님의 친구 신청 거절', { name })}>
          {t('거절')}
        </button>
      </span>
      <span className="fr-done is-ok" data-fr-show="accepted" role="status">
        <Check className="w-3.5 h-3.5" aria-hidden /> {t('친구가 됐어요')}
      </span>
      <span className="fr-done" data-fr-show="declined" role="status">
        {t('거절했어요')}
      </span>
    </div>
  )
}
