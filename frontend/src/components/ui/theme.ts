import { useCallback, useEffect, useState } from 'react'
import { storage } from '../../lib/storage'

/** Only the theme choice is persisted ('light' | 'dark'); with no choice, follow the OS. */
export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => {
      if (storage.get('theme')) return
      document.documentElement.classList.toggle('dark', mq.matches)
      setDark(mq.matches)
    }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const toggle = useCallback(() => {
    const next = !document.documentElement.classList.contains('dark')
    document.documentElement.classList.toggle('dark', next)
    storage.set('theme', next ? 'dark' : 'light')
    setDark(next)
  }, [])
  return { dark, toggle }
}
