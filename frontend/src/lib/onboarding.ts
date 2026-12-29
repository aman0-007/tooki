import { useCallback, useState, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { storage } from './storage'

const DISMISS_KEY = 'tki_onboarding_dismissed'
const SEEN_KEY = 'tki_logs_seen'

let logsSeen = storage.get(SEEN_KEY) === '1'
const listeners = new Set<() => void>()
export function markLogsSeen() {
  if (logsSeen) return
  logsSeen = true
  storage.set(SEEN_KEY, '1')
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export type Step = { n: number; title: string; text: string; done: boolean; to: string; cta: string }

/** Setup progress, read from existing API data. Once dismissed it stops asking, unless `always`. */
export function useOnboarding({ always = false } = {}) {
  const seen = useSyncExternalStore(subscribe, () => logsSeen)
  const [dismissed, setDismissed] = useState(() => storage.get(DISMISS_KEY) === '1')
  const me = useQuery({ queryKey: ['me'], queryFn: api.me })
  const routes = useQuery({ queryKey: ['routes'], queryFn: api.listRoutes })
  const hasRoute = !!routes.data?.length
  const overview = useQuery({
    queryKey: ['overview', '7d'],
    queryFn: () => api.overview('7d'),
    enabled: hasRoute && !(dismissed && !always),
    // Poll while waiting for the first key or request, then stop.
    refetchInterval: (q) => ((q.state.data?.total_requests ?? 0) > 0 ? false : 5_000),
  })
  const first = routes.data?.[0]
  const hasKey = (overview.data?.active_keys ?? 0) > 0
  const hasTraffic = (overview.data?.total_requests ?? 0) > 0
  const base = first ? `/app/routes/${first.id}` : '/app/routes'

  const steps: Step[] = [
    { n: 1, title: 'Put up a door', text: 'Pick a path, and the backend that answers behind it.', done: hasRoute, to: '/app/routes', cta: 'New door' },
    { n: 2, title: 'Cut a key', text: 'A key opens one door. You see it once, so copy it somewhere safe.', done: hasKey, to: `${base}/keys`, cta: 'New key' },
    { n: 3, title: 'Knock', text: 'Send a first request from the Try it tab, or with this curl command.', done: hasTraffic, to: `${base}/test`, cta: 'Try it' },
    { n: 4, title: 'See who came', text: 'Every request lands in the log with its answer, time and request ID.', done: hasTraffic && seen, to: `${base}/logs`, cta: 'Open the log' },
  ]
  const doneCount = steps.filter((s) => s.done).length
  const dismiss = useCallback(() => {
    storage.set(DISMISS_KEY, '1')
    setDismissed(true)
  }, [])

  return {
    steps,
    doneCount,
    finished: doneCount === steps.length,
    dismissed,
    dismiss,
    loading: me.isPending || routes.isPending || (hasRoute && overview.isLoading),
    error: routes.error ?? overview.error ?? null,
    retry: () => { routes.refetch(); overview.refetch() },
    slug: me.data?.workspace_slug ?? '',
    first,
  }
}
