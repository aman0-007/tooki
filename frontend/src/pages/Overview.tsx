import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, type Range } from '../api/client'
import { CrestReading, LatencyRow, TrafficChart } from '../components/charts'
import { OnboardingCard } from '../components/Onboarding'
import { buttonClass, Card, CardHeader, ErrorState, PageHeader, Segmented, Skeleton, Table, Td, Th, cx } from '../components/ui'
import { niceMax, sumTraffic } from '../lib/chart'
import { RANGES, statsQuery } from '../lib/stats'
import { useTitle } from '../lib/title'

const pct = (n: number) => `${(n * 100).toFixed(n > 0 && n < 0.001 ? 2 : 1)}%`

function Tile({ label, value, to, className }: { label: string; value: string; to?: string; className?: string }) {
  const body = <><span className="font-display block text-3xl sm:text-4xl">{value}</span><span className="mt-1.5 block font-semibold">{label}</span></>
  const cls = cx('block rounded-lg p-5 text-[#3b0f1e] sm:p-6', className)
  return to ? <Link to={to} className={cx(cls, 'transition-transform duration-150 hover:-translate-y-1')}>{body}</Link> : <div className={cls}>{body}</div>
}

export default function Overview() {
  useTitle('Lookout')
  const [range, setRange] = useState<Range>('1h')
  const overview = useQuery({ queryKey: ['overview', range], queryFn: () => api.overview(range), ...statsQuery })
  const traffic = useQuery({ queryKey: ['traffic', range], queryFn: () => api.traffic(range), ...statsQuery })
  const latency = useQuery({ queryKey: ['latency', range], queryFn: () => api.latency(range), ...statsQuery })

  const o = overview.data
  const totals = useMemo(() => sumTraffic(traffic.data?.points), [traffic.data])
  const routes = useMemo(() => (latency.data?.routes ?? []).toSorted((a, b) => (b.p95_ms ?? 0) - (a.p95_ms ?? 0)), [latency.data])
  const max = niceMax(Math.max(0, ...routes.map((r) => r.p99_ms ?? 0)))

  return (
    <div className="space-y-5">
      <OnboardingCard />
      <PageHeader title="Who’s at the door?" actions={<Segmented<Range> label="Time range" value={range} onChange={setRange} items={RANGES} />} />

      {traffic.isPending ? <Skeleton className="h-64" /> : traffic.error ? <ErrorState message={traffic.error.message} onRetry={() => traffic.refetch()} /> : <CrestReading totals={totals} range={range} />}

      {overview.isPending ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4" role="status" aria-label="Loading stats">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px]" />)}</div>
      ) : overview.error ? (
        <ErrorState message={overview.error.message} onRetry={() => overview.refetch()} />
      ) : o && (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
          <Tile className="tint-1" label="answered from cache" value={pct(o.cache_hit_ratio ?? 0)} />
          <Tile className="tint-0" label="failed at the backend" value={pct(o.error_rate ?? 0)} />
          <Tile className="tint-2" label={o.active_routes === 1 ? 'open door' : 'open doors'} value={(o.active_routes ?? 0).toLocaleString()} to="/app/routes" />
          <Tile className="tint-3" label={o.active_keys === 1 ? 'key in use' : 'keys in use'} value={(o.active_keys ?? 0).toLocaleString()} to="/app/keys" />
        </div>
      )}

      {!traffic.error && (
        <Card>
          <CardHeader title="Knocks over time" />
          <div className="p-5 pt-4 sm:px-7 sm:pb-7">
            {traffic.isPending ? <Skeleton className="h-60 !bg-surface-2" /> : totals.total === 0 ? (
              <p className="py-8 text-muted">No requests in this range. New ones show up here within seconds. <Link to="/app/getting-started" className="font-semibold text-accent-text underline">Send your first one</Link></p>
            ) : <TrafficChart data={traffic.data} range={range} totals={totals} />}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="How long callers wait" subtitle="Slowest door first. Half of the requests are faster than p50, 99 in 100 are faster than p99. Estimated from a histogram." />
        <div className="pt-3 pb-3">
          {latency.isPending ? <div className="px-7 pb-4"><Skeleton className="h-28 !bg-surface-2" /></div> : latency.error ? (
            <div className="px-5 pb-4 sm:px-7"><ErrorState message={latency.error.message} onRetry={() => latency.refetch()} /></div>
          ) : routes.length === 0 ? (
            <p className="px-5 pb-4 text-muted sm:px-7">Times show up once a door has served requests in this range.</p>
          ) : (
            <Table caption="Estimated latency per door">
              <thead>
                <tr><Th>Door</Th><Th className="text-right">Requests</Th><Th className="hidden w-2/5 md:table-cell"><span className="flex justify-between"><span>0 ms</span><span className="num">{max.toLocaleString()} ms</span></span></Th><Th className="text-right">p50</Th><Th className="text-right">p95</Th><Th className="text-right">p99</Th></tr>
              </thead>
              <tbody>
                {routes.map((r) => (
                  <tr key={r.route_id}>
                    <Td><Link to={`/app/routes/${r.route_id}/overview`} className="font-mono text-sm font-semibold hover:underline">{r.path_prefix}</Link></Td>
                    <Td className="num text-right">{r.requests?.toLocaleString()}</Td>
                    <Td className="hidden md:table-cell"><LatencyRow r={r} max={max} /></Td>
                    {[r.p50_ms, r.p95_ms, r.p99_ms].map((v, i) => <Td key={i} className="num text-right whitespace-nowrap">{Math.round(v ?? 0).toLocaleString()} ms</Td>)}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </Card>
      <p className="text-sm text-muted">Refreshes every 10 seconds. <Link to="/app/logs" className={buttonClass('ghost', 'sm')}>Watch requests live</Link></p>
    </div>
  )
}
