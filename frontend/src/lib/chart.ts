import type { Range, StatsTraffic, TrafficPoint } from '../api/client'

/** Fixed order and colour per answer class, everywhere in the app. Checked for colour blindness. */
export const SERIES = [
  { key: 'ok_2xx', label: 'Let in', codes: '2xx', color: 'var(--chart-1)' },
  { key: 'limited_429', label: 'Too fast', codes: '429', color: 'var(--chart-2)' },
  { key: 'auth_401_403', label: 'Bad key', codes: '401, 403', color: 'var(--chart-3)' },
  { key: 'err_5xx', label: 'Failed', codes: '5xx', color: 'var(--chart-4)' },
  { key: 'other', label: 'Other', codes: '3xx, 404, 499…', color: 'var(--chart-5)' },
] as const
export type SeriesKey = (typeof SERIES)[number]['key']
export type Bucket = Record<SeriesKey, number> & { t: number; total: number }
export type Totals = Record<SeriesKey, number> & { total: number }

const SPAN: Record<Range, number> = { '1h': 3600, '24h': 86_400, '7d': 604_800 }

const read = (p: TrafficPoint) => {
  const c = Object.fromEntries(SERIES.map((s) => [s.key, p[s.key] ?? 0])) as Record<SeriesKey, number>
  return { ...c, total: SERIES.reduce((n, s) => n + c[s.key], 0) }
}

/**
 * The API leaves out empty buckets. Fill them with zeros so a quiet hour looks quiet, and merge
 * neighbours until at most `max` remain so bars stay wide enough to see and point at.
 */
export function buckets(d: StatsTraffic | undefined, range: Range, max: number): { step: number; rows: Bucket[] } {
  const step = d?.step_seconds || 60
  if (!d?.since) return { step, rows: [] }
  const start = Date.parse(d.since) / 1000
  const n = Math.floor(SPAN[range] / step) + 1
  const by = Math.max(1, Math.ceil(n / Math.max(1, max)))
  const empty = read({})
  const rows: Bucket[] = Array.from({ length: Math.ceil(n / by) }, (_, i) => ({ ...empty, t: (start + i * by * step) * 1000 }))
  for (const p of d.points ?? []) {
    const row = rows[Math.floor((Date.parse(p.time ?? '') / 1000 - start) / step / by)]
    if (!row) continue
    const v = read(p)
    for (const s of SERIES) row[s.key] += v[s.key]
    row.total += v.total
  }
  return { step: step * by, rows }
}

export function sumTraffic(points: TrafficPoint[] = []): Totals {
  const t: Totals = read({})
  for (const p of points) {
    const v = read(p)
    for (const s of SERIES) t[s.key] += v[s.key]
    t.total += v.total
  }
  return t
}

/** A round axis maximum at or above `v`, always at least 4 so small counts get whole ticks. */
export function niceMax(v: number) {
  if (v <= 4) return 4
  const p = 10 ** Math.floor(Math.log10(v))
  return (p === 1 ? [6, 8, 10] : [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10]).find((x) => x * p >= v)! * p
}

export function fmtTime(ms: number, range: Range) {
  const d = new Date(ms)
  return range === '7d'
    ? d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit' })
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
