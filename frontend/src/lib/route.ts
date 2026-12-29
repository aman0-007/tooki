import type { Route, RouteCreate, RouteUpdate } from '../api/client'

/** Same rule as the server: one or more non-empty segments, no trailing slash. */
const PREFIX = /^\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/

export type RouteFields = {
  path_prefix: string
  target_url: string
  rate_limit_rpm: string
  cache_ttl_sec: string
  max_concurrent: string
  timeout_ms: string
}

export function routeFields(r?: Route): RouteFields {
  return {
    path_prefix: r?.path_prefix ?? '',
    target_url: r?.target_url ?? '',
    rate_limit_rpm: String(r?.rate_limit_rpm ?? 60),
    cache_ttl_sec: String(r?.cache_ttl_sec ?? 0),
    max_concurrent: String(r?.max_concurrent ?? 200),
    timeout_ms: String(r?.timeout_ms ?? 5000),
  }
}

const RANGES = { rate_limit_rpm: [1, 1_000_000], cache_ttl_sec: [0, 86_400], max_concurrent: [1, 10_000], timeout_ms: [1, 30_000] } as const

export function validateRoute(f: RouteFields): Partial<Record<keyof RouteFields, string>> {
  const er: Partial<Record<keyof RouteFields, string>> = {}
  const path = f.path_prefix.trim()
  if (!PREFIX.test(path) || path.length > 100 || path.split('/').some((s) => s === '.' || s === '..'))
    er.path_prefix = 'Start with / and name at least one segment, like /orders or /v1/orders. Letters, digits and . _ ~ - only, no slash at the end.'
  try {
    const u = new URL(f.target_url.trim())
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error()
  } catch {
    er.target_url = 'Enter a full URL starting with http:// or https://.'
  }
  for (const [k, [lo, hi]] of Object.entries(RANGES) as [keyof typeof RANGES, readonly [number, number]][]) {
    const n = f[k].trim() === '' ? NaN : Number(f[k])
    if (!Number.isInteger(n) || n < lo || n > hi) er[k] = `Use a whole number from ${lo.toLocaleString()} to ${hi.toLocaleString()}.`
  }
  return er
}

export function routeBody(f: RouteFields): Omit<RouteCreate, 'is_active'> {
  return {
    path_prefix: f.path_prefix.trim(),
    target_url: f.target_url.trim(),
    rate_limit_rpm: Number(f.rate_limit_rpm),
    cache_ttl_sec: Number(f.cache_ttl_sec),
    max_concurrent: Number(f.max_concurrent),
    timeout_ms: Number(f.timeout_ms),
  }
}

/** Only what was edited, so saving a form never undoes a change made elsewhere meanwhile. */
export function routeChanges(before: Route, f: RouteFields): RouteUpdate {
  return Object.fromEntries(Object.entries(routeBody(f)).filter(([k, v]) => before[k as keyof Route] !== v))
}
