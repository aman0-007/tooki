import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from './Button'

/** The clipboard API needs HTTPS or localhost; a gateway on a plain-HTTP LAN address has neither. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch { /* fall through */ }
  const back = document.activeElement as HTMLElement | null
  const t = document.createElement('textarea')
  t.value = text
  t.setAttribute('readonly', '')
  t.style.cssText = 'position:fixed;top:0;opacity:0'
  // Stay inside an open dialog, whose focus trap would otherwise take the selection away.
  ;(back?.closest('[role=dialog]') ?? document.body).append(t)
  t.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { /* not supported */ }
  t.remove()
  back?.focus()
  return ok
}

export function CopyButton({ text, label = 'Copy', iconOnly, variant = 'secondary' }: { text: string; label?: string; iconOnly?: boolean; variant?: 'secondary' | 'ghost' | 'ink' }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  async function copy() {
    setState((await copyText(text)) ? 'ok' : 'fail')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }
  const shown = state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy failed' : label
  return (
    <Button variant={variant} size={iconOnly ? 'icon' : 'sm'} onClick={copy} aria-label={iconOnly ? label : undefined} title={iconOnly ? shown : undefined}
      icon={state === 'ok' ? <Check className="size-4" strokeWidth={2.5} aria-hidden /> : <Copy className="size-4" strokeWidth={2} aria-hidden />}>
      {iconOnly ? <span className="sr-only" aria-live="polite">{state === 'idle' ? '' : shown}</span> : <span aria-live="polite">{shown}</span>}
    </Button>
  )
}
