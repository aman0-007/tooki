import { useId } from 'react'
import { cx } from './ui/cx'

const INK = '#3b0f1e'
const WHITE = '#fff7f2'

/** Outermost pair first, so the middle feather sits on top. */
const FEATHERS = [
  { angle: -68, len: 196 },
  { angle: 68, len: 196 },
  { angle: -34, len: 214 },
  { angle: 34, len: 214 },
  { angle: 0, len: 222 },
]
const W = 76

function featherPath(len: number) {
  const a = W * 0.62, b = W * 0.6
  return `M0 0C${-a} ${-len * 0.28} ${-b} ${-len * 0.72} 0 ${-len}C${b} ${-len * 0.72} ${a} ${-len * 0.28} 0 0Z`
}

export type Mood = 'calm' | 'alert' | 'asleep' | 'shy'

/**
 * Tooki: a cockatoo with a keyhole for a beak. `crest` goes from 0 (folded, all is well)
 * to 1 (raised, something was turned away). Decorative unless given a title.
 */
export function Bird({ crest = 1, mood = 'calm', title, className, still }: { crest?: number; mood?: Mood; title?: string; className?: string; still?: boolean }) {
  const id = useId()
  const shut = mood === 'asleep' || mood === 'shy'
  return (
    <svg viewBox="72 24 368 460" className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {FEATHERS.map((f, i) => {
        const d = featherPath(f.len)
        const angle = f.angle * (0.3 + 0.7 * crest)
        const scale = 0.4 + 0.6 * crest
        return (
          <g key={f.angle} className="crest-feather" style={{ transform: `rotate(${angle}deg) scale(${scale})` }}>
            <g transform="translate(256 262)">
              <clipPath id={`${id}-${i}`}><path d={d} /></clipPath>
              <g clipPath={`url(#${id}-${i})`}>
                <path d={d} fill="#e23d2e" />
                <rect x="-80" y={-f.len * 0.88} width="160" height={f.len * 0.42} fill="#ffd034" />
                <rect x="-80" y={-f.len * 1.1} width="160" height={f.len * 0.36} fill={WHITE} />
              </g>
            </g>
          </g>
        )
      })}
      <path d="M96 300C96 228 150 204 256 204S416 228 416 300V366C416 440 366 470 256 470S96 440 96 366Z" fill={WHITE} />
      <circle cx="142" cy="376" r="29" fill="#ff9d8a" />
      <circle cx="370" cy="376" r="29" fill="#ff9d8a" />
      {shut ? (
        <path d="M153 306Q176 326 199 306M313 306Q336 326 359 306" fill="none" stroke={INK} strokeWidth="11" strokeLinecap="round" />
      ) : (
        [176, 336].map((x) => (
          <g key={x} className={still ? undefined : 'bird-lid'}>
            <circle cx={x} cy="304" r={mood === 'alert' ? 28 : 23} fill={INK} />
            <circle cx={x + 8} cy="296" r="7.5" fill={WHITE} />
          </g>
        ))
      )}
      <path d="M256 284A46 46 0 0 1 283 367.300L297 422Q300 436 286 436H226Q212 436 215 422L229 367.300A46 46 0 0 1 256 284Z" fill={INK} />
    </svg>
  )
}

/** The bird in its doorway. It is white, so on light panels it needs the dark arch behind it. */
export function Doorway({ className, ...p }: { crest?: number; mood?: Mood; className?: string }) {
  return <span className={cx('arch grid shrink-0 place-items-end justify-center overflow-hidden bg-ink px-4 pt-5', className)}><Bird {...p} className="h-full min-h-0 translate-y-1" /></span>
}

/** App icon: the bird on its tile. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cx('grid shrink-0 place-items-center overflow-hidden bg-[#3b0f1e] ring-1 ring-white/10', className)} style={{ width: size, height: size, borderRadius: size * 0.24 }}>
      <Bird still className="h-[88%]" />
    </span>
  )
}

export default function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <span className="font-display !leading-none" style={{ fontSize: Math.round(size * 0.66) }}>tooki</span>
    </span>
  )
}
