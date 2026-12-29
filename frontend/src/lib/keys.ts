import type { ApiKey } from '../api/client'

const DAY = 86_400_000

export type KeyState = 'active' | 'ending' | 'expired' | 'revoked'

/** "ending" is the last week, when callers should be moving to a new key. */
export function keyState(k: Pick<ApiKey, 'is_revoked' | 'expires_at'>, now: number): KeyState {
  if (k.is_revoked) return 'revoked'
  if (!k.expires_at) return 'active'
  const left = Date.parse(k.expires_at) - now
  return left <= 0 ? 'expired' : Math.round(left / DAY) <= 7 ? 'ending' : 'active'
}

export function timeLeft(iso: string, now: number) {
  const m = Math.max(1, Math.round((Date.parse(iso) - now) / 60_000))
  if (m < 60) return `${m} min`
  if (m < 48 * 60) return `${Math.round(m / 60)} h`
  return `${Math.round(m / 1440)} days`
}

export const EXPIRY_CHOICES = [
  { value: '', label: 'Never' },
  { value: '1', label: 'In a day' },
  { value: '7', label: 'In a week' },
  { value: '30', label: 'In 30 days' },
  { value: '90', label: 'In 90 days' },
  { value: '365', label: 'In a year' },
  { value: 'date', label: 'On a date' },
]

/** The time to send, null for never. A chosen date counts as the whole day where you are. */
export function expiryTime(choice: string, date: string, now: number): { at: string | null } | { error: string } {
  if (choice === '') return { at: null }
  if (choice !== 'date') return { at: new Date(now + Number(choice) * DAY).toISOString() }
  const t = new Date(`${date}T23:59:59`).getTime()
  if (Number.isNaN(t)) return { error: 'Pick a date.' }
  if (t <= now) return { error: 'Pick today or a later date.' }
  if (t > now + 3650 * DAY) return { error: 'Pick a date within 10 years.' }
  return { at: new Date(t).toISOString() }
}

/** Local yyyy-mm-dd, as a date input wants it. */
export function localDate(t: number) {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
