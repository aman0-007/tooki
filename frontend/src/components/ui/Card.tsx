import { useId, type HTMLAttributes, type ReactNode, type TdHTMLAttributes, type ThHTMLAttributes } from 'react'
import { cx } from './cx'

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cx('rounded-lg bg-surface', className)} />
}

export function CardHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
      <div className="min-w-0">
        <h2 className="font-display text-xl text-fg">{title}</h2>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </div>
  )
}

/** Scrolls sideways inside its own box so the page never does. */
export function Table({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[15px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}
export const Th = ({ className, ...p }: ThHTMLAttributes<HTMLTableCellElement>) => (
  <th scope="col" {...p} className={cx('border-b border-border px-4 py-3 text-[13px] font-semibold whitespace-nowrap text-muted first:pl-7 last:pr-7', className)} />
)
export const Td = ({ className, ...p }: TdHTMLAttributes<HTMLTableCellElement>) => (
  <td {...p} className={cx('border-b border-border px-4 py-3 align-middle first:pl-7 last:pr-7 [tr:last-child>&]:border-0', className)} />
)

/** One choice out of a few (time range, filter). Native radios, so keyboard use comes for free. */
export function Segmented<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { value: T; label: string }[]; label: string }) {
  const name = useId()
  return (
    <fieldset className="inline-flex max-w-full min-w-0 gap-0.5 overflow-x-auto rounded-full bg-surface p-1">
      <legend className="sr-only">{label}</legend>
      {items.map((i) => (
        <label key={i.value} className={cx('relative inline-flex min-h-10 min-w-12 cursor-pointer items-center justify-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors duration-150 has-focus-visible:outline-3 has-focus-visible:outline-accent',
          i.value === value ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg')}>
          <input type="radio" name={name} checked={i.value === value} onChange={() => onChange(i.value)} className="absolute inset-0 cursor-pointer appearance-none rounded-full outline-none" />
          {i.label}
        </label>
      ))}
    </fieldset>
  )
}

/** Pill bar for navigation between sections of one page. */
export function TabBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
      <div className="inline-flex gap-1 rounded-full bg-surface p-1">{children}</div>
    </nav>
  )
}
