import { useEffect, useMemo, useRef, useState } from 'react'
import type { LogEvent, Range, TrafficPoint } from '../api/client'
import { sumTraffic } from '../lib/chart'
import { countEvent, demoEvent, demoTraffic } from '../lib/demo'
import { RANGES } from '../lib/stats'
import { LogoMark } from './Bird'
import { CrestReading, Tile, TrafficChart } from './charts'
import { LogStream, StreamControls } from './LogList'
import { Card, CardHeader, Segmented, cx } from './ui'

const KEEP = 60
const VIEWS = [{ id: 'lookout', label: 'Lookout' }, { id: 'log', label: 'Live log' }] as const
type View = (typeof VIEWS)[number]['id']

/** The dashboard's own components on made-up traffic, for the website. Runs only while it can be seen. */
export function LivePreview() {
  const box = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>('lookout')
  const [range, setRange] = useState<Range>('1h')
  const [seen, setSeen] = useState(false)
  // People who asked for less motion start with it still, and can press Resume.
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [start] = useState(() => Date.now())
  const [base] = useState(() => ({ '1h': demoTraffic('1h', start), '24h': demoTraffic('24h', start), '7d': demoTraffic('7d', start) }))
  const [rows, setRows] = useState<LogEvent[]>(() => Array.from({ length: KEEP }, (_, i) => demoEvent(-i, start - 2000 - i * 1700)))
  const [fresh, setFresh] = useState<TrafficPoint>(() => ({ time: base['1h'].points!.at(-1)!.time }))

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting))
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  const next = useRef(1)
  useEffect(() => {
    if (!seen || paused) return
    let timer: ReturnType<typeof setTimeout>
    const knock = () => {
      if (!document.hidden) {
        const e = demoEvent(next.current++, Date.now())
        setRows((cur) => [e, ...cur].slice(0, KEEP))
        setFresh((p) => countEvent(p, e.status!))
      }
      timer = setTimeout(knock, 700 + Math.random() * 1400)
    }
    timer = setTimeout(knock, 700)
    return () => clearTimeout(timer)
  }, [seen, paused])

  const data = useMemo(() => ({ ...base[range], points: [...base[range].points!, fresh] }), [base, range, fresh])
  const totals = useMemo(() => sumTraffic(data.points), [data])

  return (
    <div ref={box} className="mt-10">
      <div className="rounded-lg border-[1.5px] border-border-strong p-2.5 sm:p-5">
        <div className="on-ink flex items-center gap-2 rounded-full bg-ink p-1.5 pl-3 text-on-ink sm:gap-4">
          <LogoMark size={32} />
          <div role="group" aria-label="Part of the dashboard" className="flex gap-1">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}
                className={cx('min-h-10 cursor-pointer rounded-full px-4 text-[15px] font-semibold whitespace-nowrap transition-colors', view === v.id ? 'bg-sun text-[#3b0f1e]' : 'text-on-ink-muted hover:bg-ink-2 hover:text-on-ink')}>
                {v.label}
              </button>
            ))}
          </div>
          <span className="ml-auto hidden rounded-full bg-ink-2 px-3 py-1 font-mono text-[13px] min-[400px]:block sm:mr-1.5">/acme</span>
        </div>

        <div className="mt-3 sm:mt-5">
          {view === 'lookout' ? (
            <div className="space-y-3 sm:space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Segmented<Range> label="Time range" value={range} onChange={setRange} items={RANGES} />
                <StreamControls conn="live" paused={paused} onToggle={() => setPaused(!paused)} />
              </div>
              <CrestReading totals={totals} range={range} />
              <div className="hidden grid-cols-4 gap-5 lg:grid">
                <Tile className="tint-1" label="answered from cache" value="31.4%" />
                <Tile className="tint-0" label="failed at the backend" value={`${((totals.err_5xx / totals.total) * 100).toFixed(1)}%`} />
                <Tile className="tint-2" label="open doors" value="4" />
                <Tile className="tint-3" label="keys in use" value="9" />
              </div>
              <Card>
                <CardHeader title="Knocks over time" />
                <div className="p-5 pt-4 sm:px-7 sm:pb-7"><TrafficChart data={data} range={range} totals={totals} /></div>
              </Card>
            </div>
          ) : (
            <LogStream limit={8} empty={{ title: '', action: null }}
              stream={{ rows, conn: 'live', paused, setPaused, initial: { isPending: false, error: null, refetch: () => {} } }} />
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-sm text-muted">The real dashboard with made-up callers. Tap around.</p>
    </div>
  )
}
