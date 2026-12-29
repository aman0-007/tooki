import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type Range, type Route } from '../api/client'
import { sumTraffic } from '../lib/chart'
import { RANGES, statsQuery } from '../lib/stats'
import { CrestReading, TrafficChart } from './charts'
import { Card, CardHeader, ErrorState, Segmented, Skeleton } from './ui'

/** Settings, traffic and estimated latency for one route. */
export function RouteOverview({ route }: { route: Route }) {
  const [range, setRange] = useState<Range>('24h')
  const traffic = useQuery({ queryKey: ['traffic', range, route.id], queryFn: () => api.traffic(range, route.id), ...statsQuery })
  // The latency endpoint has no route filter: pick this route's row.
  const latency = useQuery({ queryKey: ['latency', range], queryFn: () => api.latency(range), ...statsQuery })
  const totals = useMemo(() => sumTraffic(traffic.data?.points), [traffic.data])
  const lat = latency.data?.routes?.find((r) => r.route_id === route.id)

  const settings: [string, string][] = [
    ['Backend', route.target_url],
    ['Requests per minute', `${route.rate_limit_rpm.toLocaleString()} for each key`],
    ['Cache', route.cache_ttl_sec ? `${route.cache_ttl_sec.toLocaleString()} s` : 'Off'],
    ['At the same time', route.max_concurrent.toLocaleString()],
    ['Waits at most', `${route.timeout_ms.toLocaleString()} ms`],
  ]

  return (
    <div className="space-y-5">
      <Segmented<Range> label="Time range" value={range} onChange={setRange} items={RANGES} />
      {traffic.isPending ? <Skeleton className="h-64" /> : traffic.error ? <ErrorState message={traffic.error.message} onRetry={() => traffic.refetch()} /> : (
        <>
          <CrestReading totals={totals} range={range} name={route.path_prefix} />
          {totals.total > 0 && (
            <Card>
              <CardHeader title="Knocks over time" />
              <div className="p-5 pt-4 sm:px-7 sm:pb-7"><TrafficChart data={traffic.data} range={range} totals={totals} /></div>
            </Card>
          )}
        </>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="pb-6">
          <CardHeader title="How it is set" />
          <dl className="mt-3 px-5 sm:px-7">
            {settings.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-6 py-1.5">
                <dt className="shrink-0 text-muted">{k}</dt>
                <dd className={k === 'Backend' ? 'min-w-0 truncate font-mono text-sm' : 'num font-semibold'} title={v}>{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="pb-6">
          <CardHeader title="How long callers wait" subtitle="Estimated from a histogram." />
          <div className="px-5 pt-4 sm:px-7">
            {latency.isPending ? <Skeleton className="h-16 !bg-surface-2" /> : latency.error ? <ErrorState message={latency.error.message} onRetry={() => latency.refetch()} compact /> : !lat ? (
              <p className="text-muted">No requests in this range.</p>
            ) : (
              <dl className="grid grid-cols-3 gap-4">
                {([['Half are faster', lat.p50_ms], ['95 in 100', lat.p95_ms], ['99 in 100', lat.p99_ms]] as const).map(([k, v]) => (
                  <div key={k} className="flex flex-col-reverse justify-end">
                    <dt className="mt-1 text-sm text-muted">{k}</dt>
                    <dd className="font-display text-2xl sm:text-3xl">{Math.round(v ?? 0).toLocaleString()} <span className="font-sans text-base font-semibold tracking-normal text-muted">ms</span></dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
