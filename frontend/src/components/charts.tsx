import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Range, RouteLatency, StatsTraffic } from '../api/client'
import { buckets, fmtTime, niceMax, SERIES, type Totals } from '../lib/chart'
import { Bird } from './Bird'
import { Button, Table, Td, Th, cx } from './ui'

/** One number, big. */
export function Tile({ label, value, to, className }: { label: string; value: string; to?: string; className?: string }) {
  const body = <><span className="font-display block text-3xl sm:text-4xl">{value}</span><span className="mt-1.5 block font-semibold">{label}</span></>
  const cls = cx('block rounded-lg p-5 text-[#3b0f1e] sm:p-6', className)
  return to ? <Link to={to} className={cx(cls, 'transition-transform duration-150 hover:-translate-y-1')}>{body}</Link> : <div className={cls}>{body}</div>
}

const share = (n: number, total: number) => {
  if (!n || !total) return '0%'
  const p = (n / total) * 100
  return p < 0.1 ? '<0.1%' : p > 99.9 && n < total ? '>99.9%' : `${p.toFixed(p < 10 ? 1 : 0)}%`
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

const H = 240
const TOP = 10
const BASE = H - 26
const LEFT = 44

/** Stacked bars per time step, one colour per answer class, with a tooltip and a table view. */
export function TrafficChart({ data, range, totals }: { data?: StatsTraffic; range: Range; totals: Totals }) {
  const [ref, w] = useWidth()
  const [at, setAt] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const plot = Math.max(0, w - LEFT)
  const { rows } = useMemo(() => buckets(data, range, Math.max(12, Math.floor(plot / 9))), [data, range, plot])
  const max = niceMax(Math.max(0, ...rows.map((r) => r.total)))
  const bw = rows.length ? plot / rows.length : 0
  const y = (v: number) => BASE - (v / max) * (BASE - TOP)
  const shown = SERIES.filter((s) => totals[s.key] > 0 || s.key !== 'other')
  const cur = at !== null ? rows[at] : undefined
  const ticks = Math.max(2, Math.min(6, Math.floor(plot / 110)))

  function key(e: KeyboardEvent) {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (e.key === 'Escape') setAt(null)
    if (!d || !rows.length) return
    e.preventDefault()
    setAt((i) => Math.min(rows.length - 1, Math.max(0, i === null ? rows.length - 1 : i + d)))
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm" aria-label="Totals">
          {shown.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <span className="size-3 rounded-[4px]" style={{ background: s.color }} aria-hidden />
              <span className="text-muted">{s.label} <span className="font-mono text-[13px]">{s.codes}</span></span>
              <span className="num font-semibold">{totals[s.key].toLocaleString()}</span>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="-mr-2" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</Button>
      </div>
      <div ref={ref} className="relative" style={{ minHeight: H }}>
        {table ? (
          <div className="max-h-80 overflow-y-auto">
            <Table caption="Requests per time step">
              <thead><tr><Th>From</Th>{shown.map((s) => <Th key={s.key} className="text-right">{s.label}</Th>)}<Th className="text-right">All</Th></tr></thead>
              <tbody>
                {rows.filter((r) => r.total).reverse().map((r) => (
                  <tr key={r.t}><Td className="whitespace-nowrap">{fmtTime(r.t, range)}</Td>{shown.map((s) => <Td key={s.key} className="num text-right">{r[s.key].toLocaleString()}</Td>)}<Td className="num text-right font-semibold">{r.total.toLocaleString()}</Td></tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : w > 0 && (
          <>
            <svg width={w} height={H} tabIndex={0} role="img" aria-label={`Requests over the last ${range}, stacked by answer. Use the arrow keys to read each step, or show the table.`}
              className="block rounded-sm" onKeyDown={key} onBlur={() => setAt(null)} onPointerLeave={() => setAt(null)}
              onPointerMove={(e) => {
                const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / bw)
                setAt(i >= 0 && i < rows.length ? i : null)
              }}>
              {[0, 0.5, 1].map((f) => (
                <g key={f}>
                  <line x1={LEFT} x2={w} y1={y(max * f)} y2={y(max * f)} stroke="var(--chart-grid)" />
                  <text x={LEFT - 10} y={y(max * f) + 4} textAnchor="end" className="num fill-muted text-xs">{compact(max * f)}</text>
                </g>
              ))}
              {at !== null && <rect x={LEFT + at * bw} y={TOP} width={bw} height={BASE - TOP} fill="var(--surface-2)" />}
              {rows.map((r, i) => {
                let sum = 0
                const last = SERIES.findLast((s) => r[s.key] > 0)?.key
                return SERIES.map((s) => {
                  const v = r[s.key]
                  if (!v) return null
                  const y0 = y(sum), y1 = y((sum += v))
                  const gap = s.key === last ? 0 : Math.min(2, (y0 - y1) / 2)
                  const h = Math.max(1, y0 - y1 - gap)
                  const pad = Math.min(1, bw * 0.12)
                  const rad = s.key === last ? Math.min(4, (bw - pad * 2) / 2, h) : 0
                  return <path key={s.key} d={bar(LEFT + i * bw + pad, y0 - h, bw - pad * 2, h, rad)} fill={s.color} />
                })
              })}
              {rows.length > 0 && Array.from({ length: ticks }, (_, k) => {
                const i = Math.round((k * (rows.length - 1)) / (ticks - 1))
                return <text key={k} x={LEFT + (i + 0.5) * bw} y={H - 4} textAnchor={k === 0 ? 'start' : k === ticks - 1 ? 'end' : 'middle'} className="num fill-muted text-xs">{fmtTime(rows[i].t, range)}</text>
              })}
            </svg>
            {cur && at !== null && (
              <div role="status" className="pointer-events-none absolute top-0 z-10 w-44 rounded-md bg-ink p-3 text-sm text-on-ink shadow-lg"
                style={{ left: Math.max(0, Math.min(w - 176, at * bw + LEFT > w / 2 ? at * bw + LEFT - 188 : (at + 1) * bw + LEFT + 12)) }}>
                <p className="num mb-1 text-on-ink-muted">{fmtTime(cur.t, range)}</p>
                {shown.map((s) => (
                  <p key={s.key} className="flex items-center gap-2"><span className="size-2.5 rounded-[3px] ring-1 ring-white/30" style={{ background: s.color }} />{s.label}<span className="num ml-auto font-semibold">{cur[s.key].toLocaleString()}</span></p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

const compact = (n: number) => Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
const bar = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`

/**
 * The crest reading: the bird raises its crest as more knocks are turned away, and the list
 * beside it says who and why. The exact numbers are always in the text.
 */
export function CrestReading({ totals, range, name }: { totals: Totals; range: Range; name?: string }) {
  const { total } = totals
  const away = total - totals.ok_2xx
  const ratio = total ? away / total : 0
  const crest = total ? Math.min(1, Math.sqrt(ratio * 2.5)) : 0
  const failing = total > 0 && totals.err_5xx / total > 0.05
  const reasons = SERIES.filter((s) => s.key !== 'ok_2xx')
  const worst = Math.max(1, ...reasons.map((s) => totals[s.key]))
  const span = { '1h': 'hour', '24h': '24 hours', '7d': '7 days' }[range]
  return (
    <section aria-label="Traffic summary" className="on-ink grid items-center gap-x-10 gap-y-6 overflow-hidden rounded-lg bg-ink p-6 text-on-ink sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)_minmax(16rem,22rem)]">
      <Bird crest={crest} mood={total === 0 ? 'asleep' : failing ? 'alert' : 'calm'} className="mx-auto h-40 sm:h-48 lg:mx-0" />
      <div>
        <p className="text-on-ink-muted">{name ? <><span className="font-mono text-on-ink">{name}</span>, last {span}</> : `Last ${span}`}</p>
        <p className="font-display mt-2 text-5xl text-sun sm:text-6xl">{total.toLocaleString()}</p>
        <p className="mt-1 text-lg">{total === 1 ? 'knock' : 'knocks'}{total > 0 && <>, <strong className="num font-semibold">{share(totals.ok_2xx, total)}</strong> let in</>}</p>
        <p className="mt-3 max-w-sm text-on-ink-muted">
          {total === 0 ? 'Nobody has come to the door yet.' : failing ? 'Backends are failing. That is on your side of the door, not the caller’s.' : away === 0 ? 'Crest down. Nothing was turned away.' : 'The higher the crest, the more was turned away.'}
        </p>
      </div>
      <dl className="space-y-3">
        {reasons.map((s) => (
          <div key={s.key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1 text-[15px]">
            <dt>{s.label} <span className="font-mono text-[13px] text-on-ink-muted">{s.codes}</span></dt>
            <dd className="num font-semibold">{totals[s.key].toLocaleString()}</dd>
            <dd className="col-span-2 h-1.5 rounded-full bg-ink-2" aria-hidden>
              {totals[s.key] > 0 && <span className="block h-full min-w-1.5 rounded-full bg-sun" style={{ width: `${(totals[s.key] / worst) * 100}%` }} />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** p50, p95 and p99 as one line per route on a shared scale: the longer the line, the worse the tail. */
export function LatencyRow({ r, max }: { r: RouteLatency; max: number }) {
  const v = [r.p50_ms ?? 0, r.p95_ms ?? 0, r.p99_ms ?? 0]
  const x = v.map((n) => `${(n / max) * 100}%`)
  return (
    <div className="relative mx-2 h-6" aria-hidden title={v.map((n, i) => `${['p50', 'p95', 'p99'][i]} ${Math.round(n)} ms`).join(', ')}>
      <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[var(--chart-1)]/40" style={{ left: x[0], right: `calc(100% - ${x[2]})` }} />
      {x.map((left, i) => (
        <span key={i} className={cx('absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--chart-1)] ring-2 ring-surface', i === 0 ? 'bg-surface' : 'bg-[var(--chart-1)]', i === 1 && 'size-2.5')} style={{ left }} />
      ))}
    </div>
  )
}
