import type { LogEvent, Range, StatsTraffic, TrafficPoint } from '../api/client'

/** Made-up traffic for the website, shaped like the gateway's own answers. */

type Rand = () => number

const DOORS = [
  { path: '/orders', items: ['', '/1042', '/1043', '/1051/items'], ms: 18 },
  { path: '/catalog', items: ['/parrots', '/seeds', '/perches'], ms: 9, cached: 0.7 },
  { path: '/search', items: [''], ms: 34, cached: 0.3 },
  { path: '/payments', items: ['', '/8810'], ms: 62 },
]
const IPS = ['203.0.113.12', '203.0.113.40', '198.51.100.7', '198.51.100.23', '192.0.2.55']
const pick = <T,>(xs: T[], r: Rand) => xs[Math.floor(r() * xs.length)]

export function demoEvent(id: number, at: number, r: Rand = Math.random): LogEvent {
  const door = pick(DOORS, r)
  const roll = r()
  const status = roll < 0.8 ? 200 : roll < 0.9 ? 429 : roll < 0.95 ? 401 : roll < 0.97 ? 403 : roll < 0.985 ? 404 : 502
  const write = !door.cached && r() < 0.3
  const cache_hit = status === 200 && !write && r() < (door.cached ?? 0)
  // Turned away at the door is quick: the backend is never asked.
  const latency_ms = cache_hit || [401, 403, 429].includes(status) ? 1 + Math.round(r() * 2) : Math.round(door.ms * (0.7 + r() * 1.2))
  return {
    request_id: `demo-${id}`, time: new Date(at).toISOString(), status, latency_ms, cache_hit,
    method: write ? 'POST' : 'GET', path: `/acme${door.path}${pick(door.items, r)}`, path_prefix: door.path, client_ip: pick(IPS, r),
  }
}

export function countEvent(p: TrafficPoint, status: number): TrafficPoint {
  const k = status === 429 ? 'limited_429' : status === 401 || status === 403 ? 'auth_401_403' : status >= 500 ? 'err_5xx' : status < 300 ? 'ok_2xx' : 'other'
  return { ...p, [k]: (p[k] ?? 0) + 1 }
}

const STEP: Record<Range, number> = { '1h': 60, '24h': 900, '7d': 3600 }
const SPAN: Record<Range, number> = { '1h': 3600, '24h': 86_400, '7d': 604_800 }

/** Busy by day, quiet by night, with one caller who went too fast for a while. */
export function demoTraffic(range: Range, now: number, r: Rand = Math.random): StatsTraffic {
  const step = STEP[range]
  const n = SPAN[range] / step
  const end = Math.floor(now / 1000 / step) * step
  const points = Array.from({ length: n + 1 }, (_, i): TrafficPoint => {
    const t = end - (n - i) * step
    const h = new Date(t * 1000).getHours()
    const day = range === '1h' ? 1 : 0.25 + 0.75 * Math.max(0, Math.sin(((h - 6) / 16) * Math.PI))
    const all = (step / 60) * 42 * day * (0.75 + r() * 0.5)
    const rush = i > n * 0.62 && i < n * 0.7
    const failing = i > n * 0.3 && i < n * 0.33
    return {
      time: new Date(t * 1000).toISOString(),
      ok_2xx: Math.round(all), limited_429: Math.round(all * (rush ? 0.55 : 0.04 * r())), auth_401_403: Math.round(all * 0.06 * r()),
      err_5xx: Math.round(all * (failing ? 0.3 : 0.01 * r())), other: Math.round(all * 0.02 * r()),
    }
  })
  return { since: new Date((end - n * step) * 1000).toISOString(), step_seconds: step, points }
}
