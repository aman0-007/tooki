import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { CopyButton } from './CopyButton'
import { cx } from './cx'

export type CodeVariant = { label: string; code: string }

/**
 * Mono code panel with a copy button. Pass several variants (e.g. curl and JavaScript)
 * to get an ARIA tab list; pass one for a plain block. `title` labels a single block.
 */
export function CodeBlock({ variants, title, className, copyLabel = 'Copy' }: { variants: CodeVariant[]; title?: string; className?: string; copyLabel?: string }) {
  const [i, setI] = useState(0)
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const cur = variants[Math.min(i, variants.length - 1)]
  const tabs = variants.length > 1

  function key(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + variants.length) % variants.length
    setI(n)
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLElement>('[role=tab]')[n]?.focus())
  }

  return (
    <div className={cx('on-ink overflow-hidden rounded-lg bg-ink text-on-ink', className)}>
      <div className="flex min-h-13 items-center justify-between gap-2 pt-1.5 pr-2 pl-5">
        {tabs ? (
          <div ref={list} role="tablist" aria-label="Code language" onKeyDown={key} className="flex gap-4 self-stretch">
            {variants.map((v, n) => (
              <button key={v.label} role="tab" type="button" id={`${id}-t${n}`} aria-selected={n === i} aria-controls={`${id}-p`} tabIndex={n === i ? 0 : -1}
                onClick={() => setI(n)}
                className={cx('relative min-h-10 cursor-pointer font-mono text-[13px] font-medium transition-colors duration-150',
                  n === i ? 'text-sun' : 'text-on-ink-muted hover:text-on-ink')}>
                {v.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="font-mono text-[13px] text-on-ink-muted">{title ?? cur.label}</span>
        )}
        <CopyButton text={cur.code} label={copyLabel} variant="ink" />
      </div>
      <pre id={`${id}-p`} role={tabs ? 'tabpanel' : undefined} aria-labelledby={tabs ? `${id}-t${i}` : undefined} tabIndex={0}
        className="overflow-x-auto px-5 pt-1 pb-5 font-mono text-[13px] leading-relaxed">
        <code>{cur.code}</code>
      </pre>
    </div>
  )
}
