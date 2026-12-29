import { AlertTriangle, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import { Doorway } from '../Bird'
import { cx } from './cx'

const tones = {
  neutral: 'bg-surface-2 text-muted',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
}
export type Tone = keyof typeof tones

/** Small chip. Status must also be readable from its text (and optional dot), never color alone. */
export function Badge({ tone = 'neutral', mono, dot, children, className }: { tone?: Tone; mono?: boolean; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap', tones[tone], mono && 'font-mono', className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-lg bg-surface', className)} />
}

/** One plain sentence and one action, with the bird dozing beside it. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-6 rounded-lg bg-surface px-6 py-10 text-center sm:flex-row sm:text-left">
      <Doorway crest={0.1} mood="asleep" className="h-32 w-32" />
      <div>
        <p className="text-lg font-semibold text-fg">{title}</p>
        {hint && <p className="mt-1 max-w-md text-muted">{hint}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  )
}

/** Inline error banner, optionally with a retry button. */
export function ErrorState({ message, onRetry, compact }: { message: string; onRetry?: () => void; compact?: boolean }) {
  return (
    <div role="alert" className={cx('flex items-start gap-3 rounded-md bg-danger-soft text-danger', compact ? 'p-3.5' : 'p-5')}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" strokeWidth={2} aria-hidden />
      <div className="min-w-0 flex-1 break-words"><span className="sr-only">Error: </span>{message}</div>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={<RefreshCw className="size-3.5" strokeWidth={2} aria-hidden />} onClick={onRetry} className="!text-fg">Retry</Button>
      )}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl text-fg sm:text-[44px]">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
