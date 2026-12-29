import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type LogEvent } from '../api/client'
import type { Tone } from '../components/ui'

export const MAX_ROWS = 200 // also the largest window /api/logs/recent serves

const SETTLE_MS = 1500

export type Conn = 'connecting' | 'live' | 'reconnecting'

export function statusTone(s: number): Tone {
  if (s >= 500) return 'danger'
  if (s === 429) return 'warning'
  if (s === 401 || s === 403) return 'info'
  if (s >= 200 && s < 300) return 'success'
  return 'neutral'
}

/** What an answer meant, in words. Colour is never the only cue. */
export function statusWord(s: number) {
  if (s === 429) return 'too fast'
  if (s === 401 || s === 403) return 'bad key'
  if (s === 499) return 'client left'
  if (s >= 500) return 'failed'
  if (s >= 200 && s < 300) return 'let in'
  return 'other'
}

/** Newest first, one row per request. The stream and the recent list overlap, so ids are compared. */
export function mergeLogs(cur: LogEvent[], add: LogEvent[], max = MAX_ROWS): LogEvent[] {
  const seen = new Set<string>()
  return [...add, ...cur]
    .filter((e) => {
      const id = e.request_id ?? ''
      if (!id) return true
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
    .sort((a, b) => Date.parse(b.time ?? '') - Date.parse(a.time ?? ''))
    .slice(0, max)
}

/** Recent rows plus the live feed, for the whole workspace or one route. */
export function useLogStream(routeId?: string) {
  const [rows, setRows] = useState<LogEvent[]>([])
  const [conn, setConn] = useState<Conn>('connecting')
  const [paused, setPausedState] = useState(false)
  const pausedRef = useRef(false)

  const limit = routeId ? MAX_ROWS : 100
  const initial = useQuery({
    queryKey: ['recent-logs', routeId ?? 'all'],
    queryFn: () => api.recentLogs(limit, routeId),
    refetchOnMount: 'always',
  })
  const { refetch } = initial
  const [merged, setMerged] = useState<typeof initial.data>(undefined)
  if (initial.data && initial.data !== merged && !paused) {
    setMerged(initial.data)
    setRows((cur) => mergeLogs(cur, initial.data.logs))
  }

  useEffect(() => {
    let es: EventSource | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let settle: ReturnType<typeof setTimeout> | undefined
    let tries = 0
    let dropped = false
    let gone = false
    const open = () => {
      if (gone) return
      es = new EventSource('/api/logs/stream', { withCredentials: true })
      es.onopen = () => {
        tries = 0
        setConn('live')
        if (dropped) refetch() // fetch what was missed while the stream was down
        dropped = false
        // Rows reach the database up to half a second after the answer, so look again once settled.
        clearTimeout(settle)
        settle = setTimeout(refetch, SETTLE_MS)
      }
      es.onerror = () => {
        dropped = true
        setConn('reconnecting')
        // The browser retries dropped connections, but gives up for good after an error answer.
        if (es?.readyState !== EventSource.CLOSED) return
        clearTimeout(timer)
        timer = setTimeout(open, Math.min(30_000, 1000 * 2 ** tries++))
      }
      es.addEventListener('log', (m) => {
        if (pausedRef.current) return
        try {
          const e = JSON.parse((m as MessageEvent).data) as LogEvent
          if (routeId && e.route_id !== routeId) return
          setRows((cur) => mergeLogs(cur, [e]))
        } catch { /* ignore a malformed frame */ }
      })
    }
    open()
    return () => {
      gone = true
      clearTimeout(timer)
      clearTimeout(settle)
      es?.close()
    }
  }, [routeId, refetch])

  const setPaused = useCallback((p: boolean) => {
    pausedRef.current = p
    setPausedState(p)
    if (p) return
    refetch() // catch up on what arrived while paused
    setTimeout(refetch, SETTLE_MS)
  }, [refetch])

  return { rows, conn, paused, setPaused, initial }
}
