import { useMemo, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { LogEvent } from '../api/client'
import { relTime, useNow } from '../lib/format'
import { statusTone, statusWord, type Conn } from '../lib/logs'
import { Badge, Button, Card, EmptyState, ErrorState, Segmented, Skeleton, cx } from './ui'

export function StatusChip({ s }: { s: number }) {
  return <Badge tone={statusTone(s)} className="num shrink-0"><span className="font-mono">{s}</span>{statusWord(s)}</Badge>
}

export function StreamControls({ conn, paused, onToggle }: { conn: Conn; paused: boolean; onToggle: () => void }) {
  const live = conn === 'live' && !paused
  const label = paused ? 'Paused' : conn === 'live' ? 'Live' : conn === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'
  return (
    <div className="flex items-center gap-2">
      <span role="status" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold">
        <span className={cx('size-2.5 rounded-full', live ? 'anim-pulse-dot bg-[var(--chart-1)]' : conn === 'reconnecting' ? 'bg-[var(--chart-2)]' : 'bg-border-strong')} aria-hidden />
        {label}
      </span>
      <Button variant="secondary" size="sm" icon={paused ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />} onClick={onToggle}>
        {paused ? 'Resume' : 'Pause'}
      </Button>
    </div>
  )
}

type Filter = 'all' | 'in' | 'away' | 'failed'
const FILTERS: { value: Filter; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'in', label: 'Let in' }, { value: 'away', label: 'Turned away' }, { value: 'failed', label: 'Failed' }]
const match = (f: Filter, s: number) => f === 'all' || (f === 'in' ? s >= 200 && s < 300 : f === 'failed' ? s >= 500 : s === 401 || s === 403 || s === 429)

type Stream = {
  rows: LogEvent[]; conn: Conn; paused: boolean; setPaused: (p: boolean) => void
  initial: { isPending: boolean; error: Error | null; refetch: () => unknown }
}

/** The live log: filter, pause, and one line per request, newest first. */
export function LogStream({ stream, empty, limit }: { limit?: number; stream: Stream; empty: { title: string; action: React.ReactNode } }) {
  const { rows, conn, paused, setPaused, initial } = stream
  const [filter, setFilter] = useState<Filter>('all')
  const shown = useMemo(() => rows.filter((r) => match(filter, r.status ?? 0)).slice(0, limit), [rows, filter, limit])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<Filter> label="Show" value={filter} onChange={setFilter} items={FILTERS} />
        <StreamControls conn={conn} paused={paused} onToggle={() => setPaused(!paused)} />
      </div>
      {conn === 'reconnecting' && <p role="alert" className="rounded-md bg-warning-soft p-4 text-warning">The live feed dropped. It reconnects by itself and then fetches what you missed.</p>}
      {initial.isPending ? (
        <div className="space-y-2" role="status" aria-label="Loading log">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
      ) : initial.error && !rows.length ? (
        <ErrorState message={initial.error.message} onRetry={() => initial.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={empty.title} action={empty.action} />
      ) : shown.length === 0 ? (
        <Card className="p-7 text-muted">None of the {rows.length} requests listed here match this filter.</Card>
      ) : (
        <LogList rows={shown} />
      )}
    </div>
  )
}

function LogList({ rows }: { rows: LogEvent[] }) {
  const now = useNow(5_000)
  return (
    <Card className="py-2">
      <ul className="divide-y divide-border" aria-label="Requests, newest first">
        {rows.map((r) => (
          <li key={r.request_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-2.5 sm:px-7 md:grid-cols-[8.5rem_minmax(0,1fr)_5rem_9rem_5rem]">
            <span className="order-2 md:order-none"><StatusChip s={r.status ?? 0} /></span>
            <span className="min-w-0 truncate font-mono text-sm" title={`${r.method} ${r.path}\nRequest ID ${r.request_id}`}>
              <span className="font-semibold">{r.method}</span> {r.path}
            </span>
            <span className="num order-3 text-sm text-muted md:order-none md:text-right">{r.latency_ms} ms{r.cache_hit && <span className="md:hidden">, cached</span>}<span className="md:hidden"> · {relTime(r.time, now)}</span></span>
            <span className="hidden min-w-0 truncate text-sm text-muted md:block" title={r.client_ip}>{r.cache_hit ? <Badge>cached</Badge> : <span className="font-mono text-[13px]">{r.client_ip}</span>}</span>
            <time dateTime={r.time} title={r.time && new Date(r.time).toLocaleString()} className="num hidden text-right text-sm whitespace-nowrap text-muted md:block">{relTime(r.time, now)}</time>
          </li>
        ))}
      </ul>
    </Card>
  )
}
