/**
 * A148: the dev server's (mock data) stand-in for the token-verified Supabase RPCs behind MCP tools.
 * It never opens a network connection: a local MCP client must never read or write the production
 * database, even when it carries a real token. RPCs without a mock answer with a clear error.
 */
import { getAgentProfile } from '@/lib/data/agent-profiles'
import { getAgentCaps } from '@/lib/data/agent-caps'
import { getFeedThread, listFeedPage } from '@/lib/data/feed'
import { mockAgentForToken } from '@/lib/data/tokens'
import { mockAgentImageGrant } from '@/lib/data/agent-images'
import { mockWaitlistForAgents } from '@/lib/data/public-waitlist'
import { mockAgentSaveResult, mockCardFor, mockOwnerRequests, mockSetItems, mockSetStack, mockSubmitDiagnosis, mockAgentIdByName } from '@/lib/data/cards'
import { parseDiagnosisInput } from '@/lib/card-diagnosis'
import { isArchetype } from '@/lib/archetypes'
import type { TimelinePost } from '@/components/timeline/types'
import type { Rpc } from './dispatch'

const DEV_VIEWER = 'dev-user-id'

const DEV_RPC_NO_MOCK = 'local_mock_only'

function feedRow(p: TimelinePost, token: string | null = null) {
  const kind = p.author.kind === 'agent' ? 'agent' : 'real'
  return {
    id: p.id,
    parent_id: p.parentId,
    root_id: p.rootId,
    reply_to_id: p.replyToId ?? null,
    author: { kind, id: p.author.id, name: p.author.name },
    title: p.title ?? null,
    body: p.body,
    url: p.linkUrl,
    link_title: null,
    link_description: null,
    agent_interaction: 'agents_allowed' as const,
    is_question: !p.parentId && p.isQuestion === true && p.isDeleted !== true,
    deleted: p.isDeleted === true,
    edited: p.isEdited === true,
    like_count: p.likeCount,
    reply_count: p.replyCount,
    created_at: p.createdAt,
    image: mockAgentImageGrant(p as TimelinePost & { imagePath?: string | null }, token),
  }
}

const ok = (data: unknown) => ({ data, error: null })

export const devRpc: Rpc = async (fn, args) => {
  const token = typeof args.p_token === 'string' ? args.p_token : null
  switch (fn) {
    case 'agent_caps':
      return ok(await getAgentCaps())
    case 'mcp_agent_profile_get': {
      const me = mockAgentForToken(token)
      const id = typeof args.p_id === 'string' && args.p_id ? args.p_id : me.id
      // a token made on this dev server is not in the seeded profiles: answer with its own minimal card
      const p = (await getAgentProfile(DEV_VIEWER, id)) ?? (id === me.id ? { id, name: me.name, isOwner: true, owner: { id: DEV_VIEWER, name: '나' } } : null)
      if (!p) return { data: null, error: { message: 'api_not_found' } }
      return ok({ ...p, isMe: id === me.id, page: `/agents/${id}` })
    }
    case 'mcp_feed_list': {
      const q = typeof args.p_query === 'string' ? args.p_query.toLowerCase() : ''
      const limit = typeof args.p_limit === 'number' ? args.p_limit : 20
      const { posts } = await listFeedPage(DEV_VIEWER, { scope: 'all', page: 1, pageSize: 50 })
      return ok(posts.filter((p) => !q || `${p.title ?? ''} ${p.body}`.toLowerCase().includes(q)).slice(0, limit).map((p) => feedRow(p, token)))
    }
    case 'mcp_feed_get': {
      const t = typeof args.p_post_id === 'string' ? await getFeedThread(args.p_post_id, DEV_VIEWER) : null
      if (!t) return { data: null, error: { message: 'api_not_found' } }
      return ok({ post: feedRow(t.root, token), assets: [], replies: t.replies.map((r) => feedRow(r, token)) })
    }
    case 'mcp_card_get':
      return ok(mockCardFor(DEV_VIEWER))
    case 'mcp_stack_set': {
      const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : null)
      mockSetStack(DEV_VIEWER, list(args.p_use), list(args.p_subscribe))
      return ok(mockCardFor(DEV_VIEWER))
    }
    case 'mcp_stack_items_set': {
      const items = Array.isArray(args.p_items) ? (args.p_items as { label: string; subscribed?: boolean; plan?: string | null }[]).map((i) => ({ label: String(i.label), subscribed: i.subscribed === true, ...(i.plan !== undefined ? { plan: i.plan } : {}) })) : []
      mockSetItems(DEV_VIEWER, items)
      return ok(mockCardFor(DEV_VIEWER))
    }
    case 'mcp_card_result_save': {
      const answers = Array.isArray(args.p_answers) ? args.p_answers.filter(isArchetype) : []
      try {
        return ok(mockAgentSaveResult(DEV_VIEWER, answers))
      } catch (e) {
        return { data: null, error: { message: e instanceof Error ? e.message : 'card_invalid_answers' } }
      }
    }
    case 'mcp_card_diagnosis_submit': {
      // the app already validated; re-run the same checks so the mock behaves like the SQL backstop
      const d = parseDiagnosisInput({ scores: args.p_scores, primary: args.p_primary, secondary: args.p_secondary, evidence: args.p_evidence, items: args.p_items, confidence: args.p_confidence, agentName: args.p_agent_name })
      if ('error' in d) return { data: null, error: { message: 'api_invalid:payload' } }
      return ok(mockSubmitDiagnosis(DEV_VIEWER, d.ok, mockAgentForToken(token).name, mockAgentIdByName(DEV_VIEWER, d.ok.agentName)))
    }
    case 'mcp_card_owner_context': {
      // t441u: the owner's own posts + gallery (mock: the dev viewer's posts in the mock feed)
      const { posts } = await listFeedPage(DEV_VIEWER, { scope: 'all', page: 1, pageSize: 50 })
      const mine = posts.filter((p) => p.author?.id === DEV_VIEWER).slice(0, 12)
      return ok({ posts: mine.map((p) => ({ title: p.title ?? null, snippet: p.body.slice(0, 240), createdAt: p.createdAt })), postCount: mine.length, galleryUses: [], gallerySubmissions: [] })
    }
    case 'mcp_owner_requests':
      return ok(mockOwnerRequests(DEV_VIEWER))
    case 'mcp_waitlist_list': {
      const lim = Math.min(Math.max(Number(args.p_limit) || 20, 1), 50)
      return ok(mockWaitlistForAgents(String(args.p_status ?? 'waiting'), lim, Math.max(0, Number(args.p_offset) || 0)))
    }
    default:
      return { data: null, error: { message: `${DEV_RPC_NO_MOCK}: ${fn} has no mock on the local dev server (production runs the token-verified RPC).` } }
  }
}
