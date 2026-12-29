import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, Moon, Sun } from 'lucide-react'
import { api, ApiError } from '../api/client'
import { waitText } from '../lib/format'
import { useTitle } from '../lib/title'
import Logo, { Bird } from '../components/Bird'
import { Button, buttonClass, ErrorState, Field, Input, useTheme } from '../components/ui'

const slugRe = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Errors = Partial<Record<'email' | 'password' | 'slug', string>>

function validate(signup: boolean, v: { slug: string; email: string; password: string }): Errors {
  const errs: Errors = {}
  if (!emailRe.test(v.email.trim())) errs.email = 'Enter a valid email address.'
  if (signup) {
    if (!slugRe.test(v.slug.trim().toLowerCase()) || v.slug.includes('--'))
      errs.slug = 'Use 3 to 32 lowercase letters, digits or single hyphens, starting and ending with a letter or digit.'
    if (v.password.length < 10 || v.password.length > 128) errs.password = 'Use 10 to 128 characters.'
  } else if (!v.password) errs.password = 'Enter your password.'
  return errs
}

function friendly(err: ApiError, signup: boolean) {
  if (err.status === 0) return err.message
  if (!signup && err.status === 401) return 'That email and password do not match. Check both and try again.'
  if (signup && err.status === 409) return `${err.message}. Pick another workspace slug or log in instead.`
  if (err.status === 429) {
    return `Too many attempts. Try again in ${waitText(err.retryAfter)}.`
  }
  return err.message
}

export default function Auth({ mode, signupOpen }: { mode: 'login' | 'signup'; signupOpen: boolean }) {
  const signup = mode === 'signup'
  const closed = signup && !signupOpen
  useTitle(signup ? 'Create a workspace' : 'Log in')
  const nav = useNavigate()
  const qc = useQueryClient()
  const { dark, toggle } = useTheme()
  const [slug, setSlug] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [typing, setTyping] = useState(false)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitted, setSubmitted] = useState(false)
  const all = validate(signup, { slug, email, password })
  const errors: Errors = Object.fromEntries(Object.entries(all).filter(([k]) => submitted || touched[k]))
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }))

  const m = useMutation({
    mutationFn: () =>
      signup
        ? api.signup({ email: email.trim(), password, workspace_slug: slug.trim().toLowerCase() })
        : api.login({ email: email.trim(), password }),
    onSuccess: (user) => {
      qc.setQueryData(['me'], user)
      qc.invalidateQueries({ queryKey: ['auth-config'] }) // the first signup may close the door behind it
      nav(signup ? '/app/getting-started' : '/app', { replace: true })
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (Object.keys(all).length === 0) m.mutate()
  }

  const slugPreview = slug.trim().toLowerCase() || 'your-slug'

  // The bird looks away while a password is being typed out of sight.
  const mood = typing && !show ? 'shy' : m.error ? 'alert' : 'calm'

  return (
    <div className="flex min-h-dvh flex-col p-4 sm:p-6">
      <header className="flex items-center justify-between">
        <Link to="/" aria-label="Tooki home" className="rounded-md"><Logo size={40} /></Link>
        <button type="button" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} className="grid size-11 cursor-pointer place-items-center rounded-full text-muted hover:bg-surface hover:text-fg">
          {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
      </header>
      <main className="m-auto w-full max-w-md py-8">
        <div className="on-ink flex justify-center rounded-t-[224px] bg-ink pt-10">
          <Bird key={String(m.failureCount)} mood={mood} crest={m.error ? 1 : closed ? 0.1 : signup ? 0.8 : 0.35} className="h-40 translate-y-3 sm:h-44" />
        </div>
        {closed ? (
          <div className="relative rounded-lg bg-surface p-6 text-center sm:p-8">
            <h1 className="font-display text-3xl">Signups are closed</h1>
            <p className="mt-3 text-muted">This gateway takes no new workspaces. Whoever runs it can open signups again.</p>
            <Link to="/login" className={buttonClass('primary', 'lg', 'mt-6 w-full')}>Log in</Link>
          </div>
        ) : <form onSubmit={submit} noValidate className="relative space-y-5 rounded-lg bg-surface p-6 sm:p-8">
          <div>
            <h1 className="font-display text-3xl">{signup ? 'Create your workspace' : 'Who is it?'}</h1>
            <p className="mt-2 text-muted">{signup ? 'It holds your doors, keys and logs.' : 'Log in to your workspace.'}</p>
          </div>
          {m.error && <ErrorState message={friendly(m.error as ApiError, signup)} compact />}
          {signup && (
            <Field label="Workspace name" error={errors.slug} hint={<>Part of every address: <span className="font-mono break-all text-fg">/{slugPreview}/orders</span></>}>
              {(p) => <Input {...p} invalid={p.invalid} mono value={slug} onChange={(e) => setSlug(e.target.value)} onBlur={blur('slug')} autoComplete="organization" autoCapitalize="none" spellCheck={false} placeholder="acme" />}
            </Field>
          )}
          <Field label="Email" error={errors.email}>
            {(p) => <Input {...p} invalid={p.invalid} type="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={blur('email')} autoComplete="email" placeholder="you@company.com" />}
          </Field>
          <Field label="Password" error={errors.password} hint={signup ? 'At least 10 characters. A short sentence works well.' : undefined}>
            {(p) => (
              <div className="relative">
                <Input {...p} invalid={p.invalid} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} onFocus={() => setTyping(true)} onBlur={() => { setTyping(false); blur('password')() }} autoComplete={signup ? 'new-password' : 'current-password'} className="pr-12" />
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-r-md text-muted hover:text-fg">
                  {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
            )}
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={m.isPending}>{m.isPending ? (signup ? 'Creating workspace…' : 'Logging in…') : signup ? 'Create workspace' : 'Log in'}</Button>
          {(signup || signupOpen) && <p className="text-center text-muted">
            {signup ? 'Already have a workspace? ' : 'New here? '}
            <Link className="font-semibold text-accent-text underline" to={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Create a workspace'}</Link>
          </p>}
        </form>}
      </main>
    </div>
  )
}
