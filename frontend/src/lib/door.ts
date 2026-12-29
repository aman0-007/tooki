import type { Route } from '../api/client'

/** Open: taking requests. Shut: paused by you. Tripped: the breaker stopped calls to a failing backend. */
export function doorState(r: Pick<Route, 'is_active' | 'breaker_state'>) {
  if (!r.is_active) return { word: 'Shut', tone: 'neutral', hint: 'Paused. Callers get 404 until you open it.' } as const
  if (r.breaker_state === 'open') return { word: 'Tripped', tone: 'danger', hint: 'The backend kept failing, so calls to it are on hold. Callers get 503.' } as const
  if (r.breaker_state === 'half-open') return { word: 'Testing', tone: 'warning', hint: 'Letting a few requests through to see if the backend is back.' } as const
  return { word: 'Open', tone: 'success', hint: 'Taking requests.' } as const
}

