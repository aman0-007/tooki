import { CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Ctx, type ToastItem as T } from './toastCtx'


const icon = { success: CheckCircle2, error: XCircle, info: Info }
const color = { success: 'text-[#7fdcc8]', error: 'text-[#ffb0a6]', info: 'text-[#cdbcff]' }
let seq = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<T[]>([])
  const dismiss = (id: number) => setItems((l) => l.filter((t) => t.id !== id))
  const toast = useCallback((text: string, kind: T['kind'] = 'success') => {
    const id = ++seq
    setItems((l) => [...l.slice(-3), { id, kind, text }])
    setTimeout(() => setItems((l) => l.filter((t) => t.id !== id)), 5000)
  }, [])
  const value = useMemo(() => ({ toast }), [toast])
  return (
    <Ctx.Provider value={value}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-24 z-[70] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 max-sm:mb-0">
        {items.map((t) => {
          const I = icon[t.kind]
          return (
            <div key={t.id} className="anim-sheet pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-[20px] bg-ink p-4 text-on-ink shadow-lg">
              <I className={`mt-0.5 size-5 shrink-0 ${color[t.kind]}`} strokeWidth={2} aria-hidden />
              <span className="min-w-0 flex-1 break-words">{t.text}</span>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="-m-2 grid size-10 place-items-center rounded-full text-on-ink-muted hover:text-on-ink"><X className="size-4" strokeWidth={2} /></button>
            </div>
          )
        })}
      </div>
    </Ctx.Provider>
  )
}
