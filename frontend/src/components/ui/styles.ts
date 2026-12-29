import { cx } from './cx'

const variants = {
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover',
  sun: 'bg-sun text-[#3b0f1e] hover:brightness-95',
  secondary: 'bg-transparent text-fg ring-[1.5px] ring-inset ring-border-strong hover:bg-surface-2',
  ghost: 'text-muted hover:bg-surface-2 hover:text-fg',
  ink: 'text-on-ink-muted hover:bg-ink-2 hover:text-on-ink',
  danger: 'bg-danger text-danger-fg hover:opacity-90',
}

export type ButtonVariant = keyof typeof variants

export function buttonClass(variant: ButtonVariant = 'primary', size: 'md' | 'sm' | 'lg' | 'icon' = 'md', className?: string) {
  return cx(
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55',
    size === 'lg' && 'min-h-13 px-7 text-base',
    size === 'md' && 'min-h-11 px-5 text-[15px]',
    size === 'sm' && 'min-h-10 px-3.5 text-sm',
    size === 'icon' && 'size-10',
    variants[variant],
    className,
  )
}

export const tabLinkClass = (active: boolean) =>
  cx('inline-flex min-h-10 items-center rounded-full px-4 text-[15px] font-semibold whitespace-nowrap transition-colors duration-150',
    active ? 'bg-primary text-primary-fg' : 'text-muted hover:bg-surface-2 hover:text-fg')
