import { AlertTriangle, ShieldAlert, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from './Button'
import { CopyButton } from './CopyButton'
import { ErrorState } from './Feedback'
import { cx } from './cx'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/** Focus-trapping dialog. Bottom sheet below sm, centered card above. Esc closes when dismissible. */
export function Modal({ title, description, onClose, children, dismissible = true, icon }: {
  title: string; description?: ReactNode; onClose: () => void; children: ReactNode; dismissible?: boolean; icon?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current!
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el
    first.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) { e.stopPropagation(); closeRef.current() }
      if (e.key !== 'Tab') return
      const f = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (!f.length) { e.preventDefault(); return }
      const a = document.activeElement
      if (e.shiftKey && (a === f[0] || a === el)) { e.preventDefault(); f[f.length - 1].focus() }
      else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [dismissible])
  return (
    <div className="anim-fade fixed inset-0 z-50 flex items-end justify-center bg-scrim sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && dismissible && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={description ? `${id}-d` : undefined}
        className="anim-sheet max-h-[92dvh] w-full overflow-y-auto rounded-t-lg bg-surface p-5 pb-8 shadow-lg outline-none sm:max-w-xl sm:rounded-lg sm:p-7"
      >
        <div className="mb-4 flex items-start gap-3">
          {icon}
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-t`} className="font-display text-2xl text-fg">{title}</h2>
            {description && <p id={`${id}-d`} className="mt-2 text-muted">{description}</p>}
          </div>
          {dismissible && (
            <button onClick={onClose} aria-label="Close" className="-m-2 grid size-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-fg"><X className="size-4" strokeWidth={2} /></button>
          )}
        </div>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, message, confirmLabel, busy, error, onConfirm, onCancel }: {
  title: string; message: string; confirmLabel: string; busy?: boolean; error?: string; onConfirm: () => void; onCancel: () => void
}) {
  return (
    <Modal title={title} description={message} onClose={onCancel}
      icon={<AlertTriangle className="mt-1 size-5 shrink-0 text-danger" strokeWidth={2} aria-hidden />}>
      {error && <div className="mb-3"><ErrorState message={error} compact /></div>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} data-autofocus>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} loading={busy}>{confirmLabel}</Button>
      </div>
    </Modal>
  )
}

/** One-time secret dialog. The secret lives only in the caller's state and is cleared on close. */
export function SecretDialog({ title, secretLabel, secret, note, onClose }: { title: string; secretLabel: string; secret: string; note?: string; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose} dismissible={false}
      icon={<ShieldAlert className="mt-1 size-5 shrink-0 text-warning" strokeWidth={2} aria-hidden />}>
      {note && <p className="mb-4 text-muted">{note}</p>}
      <div role="alert" className="rounded-md bg-warning-soft p-4 text-warning">
        <strong className="font-semibold">Copy the {secretLabel} now.</strong> It is shown only once and cannot be retrieved later.
      </div>
      <div className="mt-4 flex items-stretch gap-2">
        <code className="min-w-0 flex-1 rounded-md bg-surface-2 p-4 font-mono text-sm break-all select-all">{secret}</code>
        <CopyButton text={secret} iconOnly label="Copy secret" />
      </div>
      <div className="mt-5 flex justify-end">
        <Button onClick={onClose}>I have copied it</Button>
      </div>
    </Modal>
  )
}

export type MenuItem = { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean }

/** Accessible dropdown menu: Esc / outside click closes, arrow keys move. */
export function Menu({ label, trigger, items, align = 'right', header }: { label: string; trigger: ReactNode; items: MenuItem[]; align?: 'left' | 'right'; header?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    const down = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [open])
  function key(e: React.KeyboardEvent) {
    if (e.key === 'Tab') { setOpen(false); return }
    if (e.key === 'Escape') { setOpen(false); root.current?.querySelector<HTMLElement>('button')?.focus(); return }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const f = Array.from(root.current!.querySelectorAll<HTMLElement>('[role=menuitem]'))
    const i = f.indexOf(document.activeElement as HTMLElement)
    f[(i + (e.key === 'ArrowDown' ? 1 : -1) + f.length) % f.length]?.focus()
  }
  return (
    <div ref={root} className="relative" onKeyDown={key}>
      <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}
        className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-black/10">
        {trigger}
      </button>
      {open && (
        <div id={id} role="menu" aria-label={label} className={cx('anim-fade absolute z-40 mt-1 min-w-52 rounded-[20px] bg-surface p-1.5 text-fg shadow-lg ring-1 ring-border', align === 'right' ? 'right-0' : 'left-0')}>
          {header}
          {items.map((i) => (
            <button key={i.label} role="menuitem" type="button" onClick={() => { setOpen(false); i.onSelect() }}
              className={cx('flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-left font-medium hover:bg-surface-2 focus:bg-surface-2 focus:outline-none', i.danger ? 'text-danger' : 'text-fg')}>
              {i.icon}{i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
