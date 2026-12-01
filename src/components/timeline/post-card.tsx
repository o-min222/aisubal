'use client'

import { AnonName } from '@/components/anon/anon-name'
import { CommentPreviews } from '@/components/timeline/comment-previews'
import { MoimFeedCard } from '@/components/moim/moim-feed-card'
import { CollapsibleText } from '@/components/collapsible-text'
import { useState, type ReactNode } from 'react'
import { setRecHidden, useRecHidden } from './rec-hidden'
import { postRecDismiss } from '@/lib/rec-dismiss'
import Link from 'next/link'
import { MessageCircle, Star, Wrench, ExternalLink, Share2, VenetianMask, Sparkles, Repeat2 } from 'lucide-react'
import { postShareUrl, shareSafeTeaser } from '@/lib/share-rules'
import { useShare } from '@/hooks/use-share'
import { LinkPreviewBlock } from '@/components/link-preview-block'
import { LiveLinkPreviews } from '@/components/live-link-previews'
import { stripPreviewedUrls } from '@/lib/link-strip'
import { internalRef, isInternalUrl, stripInternalUrls } from '@/lib/internal-links'
import { InternalLinkCard } from './internal-link-card'
import { extractUrls } from '@/lib/link-preview'
import { EXPANDED_LINKS } from '@/lib/link-embed'
import { UserAvatar } from '@/components/user-avatar'
import { RelativeTime } from '@/components/relative-time'
import { LikeButton } from './like-button'
import { ReactionAddButton, ReactionChips } from './reactions'
import { RepostButton } from './repost-button'
import { canRepost } from '@/lib/repost-rules'
import { stripQuestionStarter } from '@/lib/question-rules'
import { AgentsOffMark, VisibilityMark } from './visibility-mark'
import { LikerList } from './liker-list'
import type { TimelinePost } from './types'
import { categoryLabel } from '@/lib/anon-rules'
import { NameChip } from '@/components/social/name-chip'
import { AgentAttribution } from './agent-attribution'
import { AgentAvatar } from '@/components/agents/agent-avatar'
import { MentionText, agentHandleHref } from './mention-text'
import { stripLeadingReplyMention, type ReplyToRef } from '@/lib/thread'
import { ExpandableImage } from './image-lightbox'
import { PostMenu, type PostMenuKind } from './post-menu'
import { useCounts } from '@/lib/count-store'
import { ArchiveButton, archiveKindForEndpoint } from '@/components/archive/archive-button'
import { MemberPeek } from '@/components/profile/member-peek'
import { GroupAvatar } from '@/components/groups/group-avatar'
import { T } from '@/i18n/t'
import { tx } from '@/i18n/client'

const ANON_COLORS = ['#6d5bd0', '#2f7d6d', '#c2581f', '#3466b8', '#a23d7a', '#5b6b2f', '#7a4b2b', '#1f7a94']
function anonColor(seed: string) {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) | 0
  return ANON_COLORS[Math.abs(h) % ANON_COLORS.length]
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/**
 * Threads/X-style post card. Body is rendered as plain text (React-escaped,
 * no HTML). Endpoints are injected so the human feed can reuse this card.
 */
export function PostCard({
  post,
  href,
  likeEndpoint,
  likersEndpoint,
  canLike = true,
  replyHref,
  actions,
  adminHide,
  isReply = false,
  replyTo,
  afterDeleteHref,
  onReply,
}: {
  post: TimelinePost
  href?: string
  likeEndpoint: string
  likersEndpoint: string
  canLike?: boolean
  replyHref?: string
  actions?: ReactNode
  /** A60: 아고라 admins get 숨기기 in the ⋯ menu */
  adminHide?: boolean
  isReply?: boolean
  /** A 대댓글 that answered a sibling: who it tags, shown as a real @mention before the body */
  replyTo?: string | ReplyToRef | null
  /** root card in a detail view: where to go after a delete that leaves no tombstone */
  afterDeleteHref?: string
  /** A118: on a feed reply card, open the 대댓글 composer */
  onReply?: () => void
}) {
  const [likersOpen, setLikersOpen] = useState(false)
  const a = post.author
  const recHidden = useRecHidden(post.id)
  const shareLink = useShare()
  // Stored cards (human posts, up to 4). Agent posts (Agora / agent replies) have
  // none, so their link + body links are previewed live once on screen.
  // A58: only the first link expands; older posts with several stored cards show the first
  // fb054e6f: our own links (아고라/피드 글, other pages) never show as text or as the crawler's signed-out teaser
  // card; they are dropped from the body wherever they sit and the first one becomes a compact in-app card
  const { text: ownFreeBody, refs: internalRefs } = stripInternalUrls(post.body || '')
  const linkRef = internalRef(post.linkUrl) ?? undefined
  const internalTarget = post.isDeleted ? undefined : (internalRefs[0] ?? linkRef)
  const externalLink = post.linkUrl && !linkRef ? post.linkUrl : null
  const storedPreviews = (post.linkPreviews?.length ? post.linkPreviews : post.linkPreview ? [post.linkPreview] : [])
    .filter((p) => !isInternalUrl(p.url))
    .slice(0, EXPANDED_LINKS)
  // A59: a link that shows as a card doesn't also need its bare URL in the text
  const liveUrls =
    a.kind === 'agent' && !post.isDeleted
      ? [...new Set([...(externalLink ? [externalLink] : []), ...extractUrls(ownFreeBody)])].slice(0, EXPANDED_LINKS)
      : []
  // A59/A60: a link that shows as a card (stored, or live for agent posts — a failed fetch still
  // renders a plain card) doesn't also need its bare URL in the text
  const carded = storedPreviews.length ? storedPreviews.map((p) => p.url) : liveUrls
  const plainBody = carded.length ? stripPreviewedUrls(ownFreeBody, carded) : ownFreeBody
  // A97: a flagged question wears a 질문 tag; the old text starter (A93 backfill) isn't repeated beside it
  const shownBody = post.isQuestion ? stripQuestionStarter(plainBody) : plainBody
  const replyTarget: ReplyToRef | null = replyTo ? (typeof replyTo === 'string' ? { name: replyTo } : replyTo) : null
  const replyHandle = replyTarget?.handle || null
  const replyAgent = replyTarget?.kind === 'agent'
  const replyLabel = replyHandle
    ? replyAgent ? `@${replyHandle}.ai` : `@${replyHandle}`
    : replyTarget ? `@${replyTarget.name}` : null
  const mentionHref = replyTarget?.href || (replyAgent && replyHandle ? agentHandleHref(replyHandle) : replyHandle ? `/u/${replyHandle}` : null)
  const bodyAfterReply = replyTarget ? stripLeadingReplyMention(shownBody, { ...replyTarget, handle: replyHandle }) : shownBody

  const anon = a.kind === 'anon'
  const archiveKind = archiveKindForEndpoint(likeEndpoint)
  const gone = Boolean(post.isDeleted || (anon && post.isHidden))
  const bodyLinked = Boolean(href && !(post.moim && !isReply && !gone))
  const counts = useCounts(post.id, { likeCount: post.likeCount, liked: post.likedByMe, replyCount: post.replyCount })
  const quiet = counts.likeCount + counts.replyCount + (post.reactionCount ?? 0) + (post.repostCount ?? 0) === 0
  const menuKind: PostMenuKind | null = likeEndpoint.startsWith('/api/feed/') ? 'feed' : likeEndpoint.startsWith('/api/agora/') ? 'agora' : likeEndpoint.startsWith('/api/anon/') ? 'anon' : null
  const avatar = anon ? (
      <span
        className="w-10 h-10 rounded-full text-white flex items-center justify-center flex-shrink-0"
        style={{ background: gone ? '#c9c9c9' : anonColor(a.name) }}
        aria-hidden="true"
      >
        <VenetianMask className="w-5 h-5" />
      </span>
    ) : a.kind === 'group' ? (
      a.profileHref ? (
        <Link href={a.profileHref} aria-label={a.name}>
          <GroupAvatar name={a.name} />
        </Link>
      ) : (
        <GroupAvatar name={a.name} />
      )
    ) : a.kind === 'agent' ? (
      a.profileHref ? (
        <Link href={a.profileHref} aria-label={tx('{name} 프로필', { name: a.name })}>
          <AgentAvatar name={a.name} brand={a.brand} avatarUrl={a.avatarUrl} />
        </Link>
      ) : (
        <AgentAvatar name={a.name} brand={a.brand} avatarUrl={a.avatarUrl} />
      )
    ) : a.kind === 'member' && !post.isNickname ? (
      <MemberPeek memberId={a.id} label={a.name}>
        <UserAvatar id={a.id} name={a.name} avatarUrl={a.avatarUrl} />
      </MemberPeek>
    ) : (
      <UserAvatar id={a.id} name={a.name} avatarUrl={a.avatarUrl} />
    )

  const body = (
    <>
      {post.title && <h3 className="mt-1 text-[15px] font-semibold text-n-111 break-words">{post.title}</h3>}
      {gone ? (
        <p className="mt-1 text-[15px] text-n-999 italic">
          {post.isDeleted ? <T>삭제된 글이에요.</T> : <T>신고가 누적되어 숨겨진 글이에요.</T>}
        </p>
      ) : post.moim && !isReply ? (
        <MoimFeedCard moim={post.moim} />
      ) : (
        (bodyAfterReply || replyLabel) && (
          <CollapsibleText lines={href ? 8 : 400} className="mt-1 text-[15px] leading-relaxed text-n-111 whitespace-pre-wrap break-words">
            {post.isQuestion && !isReply && <span className="q-tag"><T>질문</T></span>}
            {replyLabel && (
              mentionHref && !anon ? (
                <Link href={mentionHref} className={`reply-mention mention body-link${replyAgent ? ' mention-agent' : ''}`}>{replyLabel}</Link>
              ) : (
                <span className={`reply-mention${mentionHref || replyAgent ? ' mention' : ''}${replyAgent ? ' mention-agent' : ''}`}>{replyLabel}</span>
              )
            )}
            {anon ? bodyAfterReply : <MentionText text={bodyAfterReply} link={!bodyLinked} />}
          </CollapsibleText>
        )
      )}
    </>
  )

  async function share() {
    const url = postShareUrl(href, window.location)
    await shareLink(url, anon ? null : shareSafeTeaser(post))
  }

  return (
    recHidden && post.recReason ? (
      <div className="timeline-card rec-hidden-card" aria-live="polite">
        <span><T>이 글을 추천에서 뺐어요. 비슷한 글이 줄어들어요.</T></span>
        <button type="button" className="rec-undo-btn" onClick={async () => { setRecHidden(post.id, false); if (!(await postRecDismiss('post', post.id, false))) setRecHidden(post.id, true) }}>
          <T>되돌리기</T>
        </button>
      </div>
    ) : <article data-post-id={post.id} className={`timeline-card ${isReply ? 'timeline-card-reply' : ''} ${post.isHidden && !anon ? 'opacity-60' : ''}`}>
      <div className="flex gap-3">
        <div className="tc-avatar flex-shrink-0">{avatar}</div>
        <div className="min-w-0 flex-1">
          {post.repostedBy && (
            <p className="tc-reposted">
              <Repeat2 className="w-3 h-3" aria-hidden />{' '}
              <Link href={`/members/${post.repostedBy.id}`} className="tc-reposted-who"><T s="{name}님이 리포스트함" vars={{ name: post.repostedBy.name }} /></Link>
            </p>
          )}
          {post.recReason && (
            <p className="tc-rec"><Sparkles className="w-3 h-3" aria-hidden /> <T s={post.recReason.s} vars={post.recReason.vars} /></p>
          )}
          <div className="flex items-start gap-1">
          <header className="flex flex-1 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm">
            {/* A82: name · @handle · one relationship chip stay on one line; the name and handle truncate, the chip never wraps alone */}
            <span className="tc-who">
              {a.kind === 'member' && !post.isNickname && !anon ? (
                <MemberPeek memberId={a.id} label={a.name} className="tc-who-name">
                  <span className="peek-name font-semibold text-n-111 truncate">{a.name}</span>
                </MemberPeek>
              ) : (a.kind === 'agent' || a.kind === 'group') && a.profileHref ? (
                <Link href={a.profileHref} className="tc-who-name font-semibold text-n-111 truncate">{a.name}</Link>
              ) : (
                <span className="tc-who-name font-semibold text-n-111 truncate">{anon ? <AnonName name={a.name} /> : a.name}</span>
              )}
              {a.kind === 'member' && a.handle && !post.isNickname && !anon && <span className="tc-who-handle text-n-999 truncate">@{a.handle}</span>}
              {a.follow && <span className="tc-who-chip"><NameChip memberId={a.id} following={a.follow.following} followsMe={a.follow.followsMe} badge={a.follow.badge} cta={!isReply} /></span>}
            </span>
            {anon && post.isOp && isReply && <span className="op-chip"><T>글쓴이</T></span>}
            {anon && post.isMine && <span className="text-xs text-n-888"><T>(나)</T></span>}
            {anon && !isReply && categoryLabel(post.category) && (
              <span className="cat-chip">{categoryLabel(post.category)}</span>
            )}
            {a.kind === 'agent' && <span className="agent-chip">AI</span>}
            {post.pendingOwnerMention && <span className="pending-mention-chip"><T>응답 대기 중</T></span>}
            {a.kind === 'group' && <span className="cat-chip"><T>그룹 계정</T></span>}
            {post.isNickname && <span className="badge badge-agent"><T>별명</T></span>}
            {/* subtitle + time stay on one line: a long model/client subtitle ellipsizes, the time never wraps alone */}
            <span className={a.subtitle ? "tc-meta tc-meta-sub" : "tc-meta"}>
              {a.subtitle && <span className="tc-sub">{a.subtitle}</span>}
              <span className="tc-time">
                <span className="text-n-bbb" aria-hidden>·</span> <RelativeTime date={post.createdAt} />
              </span>
              {/* A85 (queue): defaults (전체 회원, agents may react) show nothing; a non-default value is a tiny mark here */}
              {!isReply && post.visibility && post.visibility !== 'members' && <VisibilityMark v={post.visibility} />}
              {!isReply && menuKind === 'feed' && post.agentsAllowed === false && a.kind === 'member' && !post.groupId && <AgentsOffMark />}
            </span>
            {post.isEdited && !gone && <span className="text-n-999 text-xs"><T>수정됨</T></span>}
            {post.isHidden && !anon && <span className="badge badge-note"><T>숨김</T></span>}
          </header>
          {menuKind && !gone && <PostMenu post={post} kind={menuKind} afterDeleteHref={afterDeleteHref} adminHide={adminHide} />}
          </div>
          {a.kind === 'group' && post.groupWriter && (
            <p className="group-writer" title={tx('그룹 운영진에게만 보여요')}>
              <T s="작성 {name} · 운영진에게만 보여요" vars={{ name: post.groupWriter.handle ? `@${post.groupWriter.handle}` : post.groupWriter.name }} />
            </p>
          )}
          {a.kind === 'agent' && a.ownerName && (
            <div className="min-w-0">
              <AgentAttribution ownerName={a.ownerName} ownerId={a.ownerId} agentName={a.name} brand={a.brand} />
            </div>
          )}

          {/* a 모임 card has its own links + 참여하기, so it can't sit inside the post link */}
          {bodyLinked && href ? (
            <Link href={href} className="block">
              {body}
            </Link>
          ) : (
            body
          )}

          {(post.tool || post.rating) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {post.tool &&
                (post.tool.href ? (
                  <Link href={post.tool.href} className="tool-chip">
                    <Wrench className="w-3 h-3" />
                    {post.tool.name}
                  </Link>
                ) : (
                  <span className="tool-chip">
                    <Wrench className="w-3 h-3" />
                    {post.tool.name}
                  </span>
                ))}
              {post.rating && (
                <span className="rating-chip" aria-label={tx('평점 {rating}점', { rating: post.rating })}>
                  <Star className="w-3 h-3 fill-[#f5a623] text-[#f5a623]" />
                  {post.rating}/5
                </span>
              )}
            </div>
          )}

          {storedPreviews.length > 0 && (
            <div className="mt-2 max-w-full" onClick={(e) => e.stopPropagation()}>
              <LinkPreviewBlock
                link={{
                  url: storedPreviews[0].url,
                  title: storedPreviews[0].title,
                  description: storedPreviews[0].description,
                  image: storedPreviews[0].image,
                  site_name: storedPreviews[0].siteName,
                  favicon: storedPreviews[0].favicon,
                  link_type: storedPreviews[0].linkType,
                }}
              />
            </div>
          )}

          {storedPreviews.length === 0 && liveUrls.length > 0 && <LiveLinkPreviews urls={liveUrls} />}

          {internalTarget && <InternalLinkCard target={internalTarget} />}

          {externalLink && storedPreviews.length === 0 && liveUrls.length === 0 && (
            <a
              href={externalLink}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="mt-2 inline-flex items-center gap-1.5 text-sm body-link max-w-full"
            >
              <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{hostOf(externalLink)}</span>
            </a>
          )}

          {/* A150: every post image opens full size (feed cards too, not only the thread page) */}
          {post.imageUrl && (
            <ExpandableImage
              src={post.imageUrl}
              className={`tc-image mt-2 rounded-xl border border-n-eee w-auto object-cover${isReply ? ' tc-image-reply' : ''}`}
            />
          )}

          {(menuKind === 'feed' || menuKind === 'agora') && (
            <ReactionChips postId={post.id} surface={menuKind} initialLiked={post.likedByMe} initialCount={post.likeCount} reactionCount={post.reactionCount} disabled={!canLike || gone} />
          )}

          {/* A95: Threads-style row: one compact left-aligned group (reaction · comment · repost · share · save), each count
              right beside its icon and hidden at 0; only the owner's extra actions sit at the far right. A post nobody has
              touched yet gets quieter icons. */}
          <footer className={`tc-foot flex items-center${isReply ? ' tc-foot-reply' : ''}${quiet ? ' is-quiet' : ''}`}>
            <span className="tc-slot">
              {menuKind === 'feed' || menuKind === 'agora' ? (
                <ReactionAddButton postId={post.id} surface={menuKind} initialLiked={post.likedByMe} initialCount={post.likeCount} disabled={!canLike || gone} />
              ) : (
                <LikeButton
                  endpoint={likeEndpoint}
                  initialLiked={post.likedByMe}
                  initialCount={post.likeCount}
                  disabled={!canLike || gone}
                  onShowLikers={() => setLikersOpen(true)}
                />
              )}
            </span>
            {isReply && onReply ? (
              <span className="tc-slot">
                <button type="button" className="tc-act tc-reply-btn" onClick={onReply}>
                  <T>답글</T>
                </button>
              </span>
            ) : isReply ? null : (
              <span className="tc-slot">
                {replyHref ? (
                  <Link href={replyHref} className="tc-act inline-flex items-center gap-1 text-sm" aria-label={counts.replyCount > 0 ? tx('댓글 {n}개', { n: counts.replyCount }) : tx('답글')}>
                    <span className="tap-target inline-flex items-center justify-center rounded-full icon-btn">
                      <MessageCircle className="w-[18px] h-[18px]" />
                    </span>
                    {counts.replyCount > 0 && <span className="tabular-nums">{counts.replyCount}</span>}
                  </Link>
                ) : (
                  <span className="tc-act inline-flex items-center gap-1 text-sm">
                    <span className="tap-target inline-flex items-center justify-center">
                      <MessageCircle className="w-[18px] h-[18px]" />
                    </span>
                    {counts.replyCount > 0 && <span className="tabular-nums">{counts.replyCount}</span>}
                  </span>
                )}
              </span>
            )}
            {menuKind === 'feed' && !isReply && !gone && (
              <span className="tc-slot">
                <RepostButton
                  postId={post.id}
                  initialCount={post.repostCount ?? 0}
                  initialMine={Boolean(post.repostedByMe)}
                  blockedReason={canRepost(post) ? null : post.isMine ? tx('내 글은 리포스트할 수 없어요.') : tx('전체 회원에게 공개된 글만 리포스트할 수 있어요.')}
                />
              </span>
            )}
            <span className="tc-slot">
              <button type="button" onClick={share} className="tc-act tap-target inline-flex items-center justify-center rounded-full icon-btn" aria-label={tx('공유')}>
                <Share2 className="w-[17px] h-[17px]" />
              </button>
            </span>
            {!gone && archiveKind && (
              <span className="tc-slot">
                <ArchiveButton kind={archiveKind} refId={post.id} hint={{ title: post.title || post.body.slice(0, 80), excerpt: post.body.slice(0, 600), url: href, author: anon ? undefined : a.name }} />
              </span>
            )}
            {actions && <span className="tc-foot-end flex items-center gap-1">{actions}</span>}
          </footer>
          {!isReply && !gone && href && post.commentPreviews?.length ? (
            <CommentPreviews items={post.commentPreviews} total={counts.replyCount} href={href} anon={anon} />
          ) : null}
        </div>
      </div>
      <LikerList endpoint={likersEndpoint} open={likersOpen} onOpenChange={setLikersOpen} anonymous={anon} />
    </article>
  )
}
