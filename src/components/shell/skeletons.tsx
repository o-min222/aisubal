'use client'

// A67: client components: a prefetched loading state no longer costs a server locale lookup (DB) per link
import { useT } from '@/i18n/client'
import { DailyQuote } from '@/components/shell/daily-quote'

/** `quote`: the route-level loading screens (t447u) lead with 오늘의 한마디 while the app opens */
export function TimelineSkeleton({ count = 4, quote = false }: { count?: number; quote?: boolean }) {
  const st = useT()
  return (
    <div className="timeline-list" aria-busy="true" aria-label={st('불러오는 중')}>
      {quote && <DailyQuote />}
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="timeline-card">
          <div className="flex gap-3">
            <span className="skeleton w-10 h-10 rounded-full flex-shrink-0" />
            <div className="flex-1 space-y-2 pt-1">
              <span className="skeleton block h-3 w-28 rounded" />
              <span className="skeleton block h-3 w-full rounded" />
              <span className="skeleton block h-3 w-4/5 rounded" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function PageSkeleton({ quote = false }: { quote?: boolean }) {
  const st = useT()
  return (
    <div className="space-y-3" aria-busy="true" aria-label={st('불러오는 중')}>
      {quote && <DailyQuote />}
      <span className="skeleton block h-7 w-40 rounded" />
      <span className="skeleton block h-24 w-full rounded-xl" />
      <span className="skeleton block h-24 w-full rounded-xl" />
      <span className="skeleton block h-24 w-full rounded-xl" />
    </div>
  )
}
