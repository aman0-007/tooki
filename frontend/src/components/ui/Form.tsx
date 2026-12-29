import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from './cx'

export const control =
  'block min-h-12 w-full rounded-md border-[1.5px] bg-surface px-4 text-base text-fg sm:text-[15px] transition-colors duration-150 placeholder:text-muted focus:border-fg focus:outline-none focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-60'

type FieldProps = { label: string; hint?: ReactNode; error?: string; children: (p: { id: string; 'aria-describedby'?: string; invalid: boolean }) => ReactNode }

/** Label + control + helper/error text, wired with htmlFor / aria-describedby. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId()
  const descId = `${id}-d`
  const msg = error ?? hint
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold text-fg">{label}</label>
      {children({ id, 'aria-describedby': msg ? descId : undefined, invalid: !!error })}
      {msg && (
        <p id={descId} className={cx('mt-1.5 text-sm', error ? 'text-danger' : 'text-muted')} role={error ? 'alert' : undefined}>
          {msg}
        </p>
      )}
    </div>
  )
}

export function Input({ invalid, mono, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; mono?: boolean }) {
  return (
    <input
      {...p}
      aria-invalid={invalid || undefined}
      className={cx(control, invalid ? 'border-danger' : 'border-border-strong', mono && 'font-mono sm:text-sm', className)}
    />
  )
}

export function Select({ invalid, className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <select {...p} aria-invalid={invalid || undefined} className={cx(control, 'appearance-none pr-9', invalid ? 'border-danger' : 'border-border-strong', className)}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" strokeWidth={2} aria-hidden />
    </div>
  )
}

/** A bolt that slides: right is open. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 disabled:opacity-55',
        checked ? 'bg-[var(--chart-1)]' : 'bg-border-strong',
      )}
    >
      <span className={cx('inline-block size-6 rounded-full bg-white transition-transform duration-200', checked ? 'translate-x-7' : 'translate-x-1')} />
    </button>
  )
}
