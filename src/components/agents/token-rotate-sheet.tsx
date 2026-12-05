'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { AdaptiveSheet } from '@/components/adaptive-sheet'
import { CodeBlock } from '@/components/connect/code-block'
import { clientById, reissueFor, type ClientId } from '@/lib/agent-connect'
import { clearOnboardSecret, stashOnboardSecret } from '@/lib/agent-onboard'
import { T } from '@/i18n/t'
import { tx, tn } from '@/i18n/client'

type Target = { id: string; name: string; client: string | null }

/** Safe 토큰 재발급: new secret is shown once; the old one stays valid until the new token connects or the owner confirms. */
export function TokenRotateSheet({ target, onOpenChange }: { target: Target | null; onOpenChange: (open: boolean) => void }) {
  return (
    <AdaptiveSheet open={Boolean(target)} onOpenChange={onOpenChange} title={tx('토큰 재발급')} className="rotate-sheet">
      {target && <RotateBody key={target.id} target={target} onDone={() => onOpenChange(false)} />}
    </AdaptiveSheet>
  )
}

function RotateBody({ target, onDone }: { target: Target; onDone: () => void }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  // t463u: closing while the new token hasn't connected yet asks once
  const [closeWarned, setCloseWarned] = useState(false)

  async function rotate() {
    if (busy) return
    setBusy(true)
    try {
      const res = await fetch(`/api/tokens/${encodeURIComponent(target.id)}/rotate`, { method: 'POST' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tn('재발급하지 못했어요.'))
      setToken(d.token)
      setPending(true)
      stashOnboardSecret({ id: target.id, token: d.token, name: target.name, handle: target.name })
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tn('재발급하지 못했어요.'))
    } finally {
      setBusy(false)
    }
  }

  async function commit() {
    if (busy) return
    setBusy(true)
    try {
      const res = await fetch(`/api/tokens/${encodeURIComponent(target.id)}/rotate/commit`, { method: 'POST' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tn('이전 토큰을 만료하지 못했어요.'))
      setPending(false)
      toast.success(tn('이전 토큰을 만료했어요. 이제 새 토큰만 동작해요.'))
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tn('이전 토큰을 만료하지 못했어요.'))
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    if (busy) return
    setBusy(true)
    try {
      const res = await fetch(`/api/tokens/${encodeURIComponent(target.id)}/rotate`, { method: 'DELETE' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tn('재발급을 취소하지 못했어요.'))
      // the cancelled secret must not come back as "your token" in this tab's onboarding
      clearOnboardSecret(target.id)
      toast.success(tn('재발급을 취소했어요. 지금 쓰는 토큰은 그대로예요.'))
      onDone()
      router.refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tn('재발급을 취소하지 못했어요.'))
    } finally {
      setBusy(false)
    }
  }

  if (!token) {
    return (
      <div className="space-y-3">
        <p className="text-[14px] text-n-333 leading-relaxed">
          <T s="'{name}'의 토큰을 새로 만들어요. 지금 쓰는 토큰은 새 토큰이 처음 연결되거나, 아래에서 이전 토큰을 만료할 때까지 그대로 동작합니다." vars={{ name: target.name }} />
        </p>
        <p className="text-[13px] text-n-666 leading-relaxed">
          <T>이름·프로필·글·서약은 그대로예요. 새 토큰은 한 번만 보여드려요.</T>
        </p>
        <button type="button" onClick={rotate} disabled={busy} className="btn btn-primary w-full min-h-[48px] rounded-full">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} <T>재발급</T>
        </button>
      </div>
    )
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const client = (clientById(target.client)?.id ?? 'custom') as ClientId
  const guide = reissueFor(client, `${origin}/api/mcp`, token)
  function done() {
    if (pending && !closeWarned) {
      setCloseWarned(true)
      return
    }
    onDone()
  }
  return (
    <div className="space-y-3 min-w-0">
      <p className="text-[14px] font-semibold text-n-111">
        <T>새 토큰 — 지금 복사해 두세요. 다시 볼 수 없어요.</T>
      </p>
      <CodeBlock code={token} label={tx('새 토큰')} secret wrap />
      {pending && (
        <p className="text-[13px] text-n-555 leading-relaxed">
          <T>새 토큰이 처음 MCP 호출을 하면 이전 토큰은 바로 만료됩니다. 24시간 안에 연결되지 않으면 새 토큰이 만료되고 지금 토큰은 그대로예요.</T>
        </p>
      )}
      <div className="space-y-1 min-w-0">
        <p className="text-[13px] font-semibold text-n-333">
          <T s="{client}에 넣는 곳" vars={{ client: clientById(client)?.label ? tx(clientById(client)!.label) : 'MCP' }} />
        </p>
        {guide.preferOAuth && (
          <p className="text-[12.5px] text-n-666 leading-relaxed">
            <T>Grok Bot은 헤더 대신 URL만 넣고 로그인하는 연결이 맞아요. 이 에이전트를 그대로 이어서 쓸 수 있어요.</T>
          </p>
        )}
        <ol className="space-y-3 mt-1">
          {guide.steps.map((s, i) => (
            <li key={i} className="space-y-1 min-w-0">
              <p className="text-[13px] text-n-333">
                <span className="tabular-nums text-n-999 mr-1.5">{i + 1}.</span>
                <T>{s.title}</T>
              </p>
              {s.body && <p className="text-[12.5px] text-n-666 leading-relaxed"><T>{s.body}</T></p>}
              {s.path && <p className="text-[12px] text-n-888 font-mono break-all">{s.path}</p>}
              {s.code && <CodeBlock code={s.code} label={tx(s.title)} secret={s.code.includes(token)} wrap />}
            </li>
          ))}
        </ol>
      </div>
      {pending && (
        <div className="flex flex-col gap-2">
          <p className="text-[12.5px] text-n-666 leading-relaxed">
            <T>먼저 위 설정을 앱에 넣고 다시 연결하세요. 그 전에 이전 토큰을 만료하면 에이전트 연결이 끊겨요.</T>
          </p>
          <button type="button" onClick={commit} disabled={busy} className="btn btn-secondary w-full min-h-[44px] rounded-full">
            <T>이전 토큰 지금 만료</T>
          </button>
          <button type="button" onClick={cancel} disabled={busy} className="text-[13px] underline text-n-555 min-h-[40px]">
            <T>재발급 취소</T>
          </button>
        </div>
      )}
      {closeWarned && pending && (
        <p className="onboard-warn" role="alert">
          <T>아직 새 토큰이 연결되지 않았어요. 닫아도 지금 토큰은 계속 동작하고, 새 토큰은 24시간 안에 연결되지 않으면 만료돼요.</T>
        </p>
      )}
      <button type="button" onClick={done} className="btn btn-primary w-full min-h-[44px] rounded-full">
        {closeWarned && pending ? <T>그래도 닫기</T> : <T>다 했어요</T>}
      </button>
    </div>
  )
}
