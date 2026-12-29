import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Activity, DoorClosed, Flag, KeyRound, LockKeyhole, LogOut, Moon, Sun, Telescope, type LucideIcon } from 'lucide-react'
import { api, type User } from '../api/client'
import { ChangePassword } from './ChangePassword'
import Logo, { LogoMark } from './Bird'
import { Menu, cx, useTheme, useToast } from './ui'

const nav: { to: string; label: string; short: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/app', label: 'Lookout', short: 'Lookout', icon: Telescope, end: true },
  { to: '/app/routes', label: 'Doors', short: 'Doors', icon: DoorClosed },
  { to: '/app/keys', label: 'Keys', short: 'Keys', icon: KeyRound },
  { to: '/app/logs', label: 'Live log', short: 'Log', icon: Activity },
  { to: '/app/getting-started', label: 'Set up', short: 'Set up', icon: Flag },
]

const IconButton = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} aria-label={label} title={label} className="grid size-10 cursor-pointer place-items-center rounded-full text-on-ink-muted hover:bg-ink-2 hover:text-on-ink">{children}</button>
)

export default function Layout({ user }: { user: User }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { dark, toggle } = useTheme()
  const { pathname } = useLocation()
  const [password, setPassword] = useState(false)
  const main = useRef<HTMLElement>(null)
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      qc.clear()
      window.location.assign('/login')
    },
    // Saying "logged out" while the session still works would be worse than an error.
    onError: (e) => toast(`Could not log out: ${e.message}`, 'error'),
  })

  // A new page starts at the top, with focus on it, like a full page load would.
  const section = pathname.split('/').slice(0, 4).join('/')
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [section])

  return (
    <div className="min-h-dvh pb-24 lg:pb-0">
      <a href="#main" className="sr-only z-[80] rounded-full bg-sun px-4 py-2 font-semibold text-[#3b0f1e] focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <header className="on-ink sticky top-0 z-30 bg-ink text-on-ink">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link to="/app" aria-label="Tooki, lookout" className="rounded-md"><span className="hidden sm:block"><Logo size={36} /></span><span className="sm:hidden"><LogoMark size={36} /></span></Link>
          <nav aria-label="Main" className="mx-auto hidden lg:block">
            <ul className="flex gap-1">
              {nav.map(({ to, label, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} className={({ isActive }) => cx('inline-flex min-h-10 items-center rounded-full px-4 font-semibold transition-colors duration-150', isActive ? 'bg-sun text-[#3b0f1e]' : 'text-on-ink-muted hover:bg-ink-2 hover:text-on-ink')}>{label}</NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-1 lg:ml-0">
            <span className="mr-2 min-w-0 truncate rounded-full bg-ink-2 px-3 py-1 font-mono text-[13px]" title="Your workspace">/{user.workspace_slug}</span>
            <IconButton label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggle}>{dark ? <Sun className="size-5" /> : <Moon className="size-5" />}</IconButton>
            <Menu
              label="Account"
              trigger={<span className="grid size-9 place-items-center rounded-full bg-[#ff9d8a] font-semibold text-[#3b0f1e] uppercase">{user.email.charAt(0)}</span>}
              header={<p className="mb-1 max-w-64 truncate border-b border-border px-3 pt-1.5 pb-2.5 text-sm text-muted">{user.email}</p>}
              items={[{ label: 'Change password', icon: <LockKeyhole className="size-4" aria-hidden />, onSelect: () => setPassword(true) }, { label: logout.isPending ? 'Logging out…' : 'Log out', icon: <LogOut className="size-4" aria-hidden />, onSelect: () => logout.mutate() }]}
            />
          </div>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="mx-auto w-full max-w-7xl p-4 pt-7 outline-none sm:px-6 sm:pt-10 lg:pb-16">
        <Outlet />
      </main>
      {password && <ChangePassword user={user} onClose={() => setPassword(false)} />}

      <nav aria-label="Main" className="on-ink fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 rounded-full bg-ink p-1.5 shadow-lg lg:hidden">
        <ul className="grid grid-cols-5">
          {nav.map(({ to, short, end, icon: I }) => (
            <li key={to}>
              <NavLink to={to} end={end} className={({ isActive }) => cx('flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-full text-xs font-semibold', isActive ? 'bg-sun text-[#3b0f1e]' : 'text-on-ink-muted')}>
                <I className="size-5" aria-hidden />{short}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
