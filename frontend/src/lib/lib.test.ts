import { describe, expect, it } from 'vitest'
import type { Route } from '../api/client'
import { buckets, niceMax, sumTraffic } from './chart'
import { countEvent, demoEvent, demoTraffic } from './demo'
import { expiryTime, keyState, localDate, timeLeft } from './keys'
import { mergeLogs } from './logs'
import { routeChanges, routeFields, validateRoute } from './route'
import { buildCurl, checkTestPath, prettyBody, validateHeaders } from './testRequest'

describe('chart', () => {
  const since = '2026-01-01T00:00:00Z'
  const data = {
    since, step_seconds: 60,
    points: [
      { time: '2026-01-01T00:00:00Z', ok_2xx: 3, other: 2 },
      { time: '2026-01-01T00:59:00Z', limited_429: 4 },
    ],
  }
  it('fills quiet minutes with zeros', () => {
    const { rows, step } = buckets(data, '1h', 100)
    expect(step).toBe(60)
    expect(rows).toHaveLength(61)
    expect(rows[0]).toMatchObject({ ok_2xx: 3, other: 2, total: 5, t: Date.parse(since) })
    expect(rows[30].total).toBe(0)
    expect(rows[59].limited_429).toBe(4)
  })
  it('merges buckets on a narrow screen without losing requests', () => {
    const { rows, step } = buckets(data, '1h', 20)
    expect(rows.length).toBeLessThanOrEqual(20)
    expect(step).toBe(240)
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(9)
  })
  it('counts every class in the total', () => {
    expect(sumTraffic(data.points)).toEqual({ ok_2xx: 3, auth_401_403: 0, limited_429: 4, err_5xx: 0, other: 2, total: 9 })
    expect(sumTraffic(undefined).total).toBe(0)
  })
  it('rounds the axis up', () => {
    for (const v of [0, 1, 5, 9, 23, 99, 101, 7345]) expect(niceMax(v)).toBeGreaterThanOrEqual(v)
  })
})

describe('mergeLogs', () => {
  const e = (id: string, time: string) => ({ request_id: id, time, status: 200 })
  it('keeps one row per request, newest first', () => {
    const cur = [e('b', '2026-01-01T00:00:02.123Z'), e('a', '2026-01-01T00:00:01Z')]
    const out = mergeLogs(cur, [e('b', '2026-01-01T00:00:02.123456Z'), e('c', '2026-01-01T00:00:03Z')])
    expect(out.map((r) => r.request_id)).toEqual(['c', 'b', 'a'])
  })
  it('is capped', () => {
    const many = Array.from({ length: 20 }, (_, i) => e(String(i), new Date(i * 1000).toISOString()))
    expect(mergeLogs([], many, 5).map((r) => r.request_id)).toEqual(['19', '18', '17', '16', '15'])
  })
})

describe('route form', () => {
  const route = { id: '1', path_prefix: '/orders', target_url: 'https://a.example', rate_limit_rpm: 60, cache_ttl_sec: 0, max_concurrent: 200, timeout_ms: 5000, is_active: true } as Route
  const ok = routeFields(route)
  it.each(['/', '', 'orders', '/orders/', '/a//b', '/a b', '/a/..'])('refuses the path %j, as the server does', (path_prefix) => {
    expect(validateRoute({ ...ok, path_prefix }).path_prefix).toBeTruthy()
  })
  it.each(['/orders', '/v1/orders', '/a.b_c~d-e'])('accepts the path %j', (path_prefix) => {
    expect(validateRoute({ ...ok, path_prefix })).toEqual({})
  })
  it('refuses numbers out of range', () => {
    expect(Object.keys(validateRoute({ ...ok, rate_limit_rpm: '0', timeout_ms: '1.5', max_concurrent: '' })).sort()).toEqual(['max_concurrent', 'rate_limit_rpm', 'timeout_ms'])
  })
  it('sends only what was edited', () => {
    expect(routeChanges(route, ok)).toEqual({})
    expect(routeChanges(route, { ...ok, timeout_ms: '900' })).toEqual({ timeout_ms: 900 })
  })
})

describe('test panel', () => {
  const base = '/acme/orders'
  it.each(['/acme/orders', '/acme/orders/1', '/acme/orders?x=/../1'])('allows %s', (p) => expect(checkTestPath(p, base, false)).toBeNull())
  it.each(['/acme/ordersx', '/other/orders', '/acme/orders/../keys', '/acme/orders/%2e%2e/keys', '/acme/orders//x', '/acme/orders\\x'])('refuses %s', (p) => expect(checkTestPath(p, base, false)).toBeTruthy())
  it('does not let a header replace the key or cookie', () => {
    expect(validateHeaders([{ name: 'X-API-Key', value: 'a' }])).toBeTruthy()
    expect(validateHeaders([{ name: 'cookie', value: 'a' }])).toBeTruthy()
    expect(validateHeaders([{ name: 'Accept', value: 'a' }])).toBeNull()
  })
  it('indents JSON, but never changes a number', () => {
    expect(prettyBody('{"a":1}', 'application/json', false)).toBe('{\n  "a": 1\n}')
    const big = '{"id":12345678901234567890}'
    expect(prettyBody(big, 'application/json', false)).toBe(big)
    expect(prettyBody('{"id":"12345678901234567890"}', 'application/json', false)).toContain('\n')
  })
  it('never puts the key in the curl command', () => {
    expect(buildCurl({ method: 'HEAD', url: 'http://x/a', headers: [], body: '' })).toBe("curl -I 'http://x/a' \\\n  -H 'X-API-Key: YOUR_API_KEY'")
  })
})

describe('key expiry', () => {
  const now = new Date(2027, 0, 10, 12).getTime()
  const inDays = (d: number) => new Date(now + d * 86_400_000).toISOString()
  it('names the state', () => {
    expect(keyState({ expires_at: null }, now)).toBe('active')
    expect(keyState({ expires_at: inDays(30) }, now)).toBe('active')
    expect(keyState({ expires_at: inDays(3) }, now)).toBe('ending')
    expect(keyState({ expires_at: inDays(7) }, now - 15_000)).toBe('ending') // the page's clock runs a little behind
    expect(keyState({ expires_at: new Date(now).toISOString() }, now)).toBe('expired')
    expect(keyState({ is_revoked: true, expires_at: inDays(-1) }, now)).toBe('revoked')
    expect([timeLeft(inDays(3), now), timeLeft(inDays(1), now), timeLeft(inDays(0), now)]).toEqual(['3 days', '24 h', '1 min'])
  })
  it('turns a choice into a time', () => {
    expect(expiryTime('', '', now)).toEqual({ at: null })
    expect(expiryTime('7', '', now)).toEqual({ at: inDays(7) })
    expect(expiryTime('date', '2027-01-10', now)).toEqual({ at: new Date(2027, 0, 10, 23, 59, 59).toISOString() }) // today still counts
    expect(expiryTime('date', '2027-01-09', now)).toHaveProperty('error')
    expect(expiryTime('date', '', now)).toHaveProperty('error')
    expect(expiryTime('date', '2047-01-01', now)).toHaveProperty('error')
    expect(localDate(now)).toBe('2027-01-10')
  })
})

describe('website demo', () => {
  it('fills every range the way the chart reads it', () => {
    const now = Date.parse('2027-03-04T15:20:30Z')
    for (const range of ['1h', '24h', '7d'] as const) {
      const d = demoTraffic(range, now, () => 0.5)
      const all = sumTraffic(d.points).total
      expect(buckets(d, range, 1000).rows.reduce((n, r) => n + r.total, 0)).toBe(all) // nothing falls outside
      expect(buckets(d, range, 1000).rows.at(-1)!.total).toBeGreaterThan(0)
    }
  })
  it('counts each caller once', () => {
    let p = {}
    for (let i = 0; i < 500; i++) p = countEvent(p, demoEvent(i, i).status!)
    expect(sumTraffic([p]).total).toBe(500)
  })
})
