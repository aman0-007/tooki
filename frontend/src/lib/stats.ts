import type { Range } from '../api/client'

export const RANGES: { value: Range; label: string }[] = [{ value: '1h', label: '1h' }, { value: '24h', label: '24h' }, { value: '7d', label: '7d' }]
/** Refresh every 10 s, and keep the last numbers on screen while the next range loads. */
export const statsQuery = { refetchInterval: 10_000, placeholderData: <T,>(p: T | undefined) => p }
