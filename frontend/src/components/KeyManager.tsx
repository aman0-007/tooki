import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, CalendarClock, Plus } from 'lucide-react'
import { api, type ApiKey, type Route } from '../api/client'
import { relTime, useNow } from '../lib/format'
import { EXPIRY_CHOICES, expiryTime, keyState, localDate, timeLeft } from '../lib/keys'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, Input, Modal, SecretDialog, Select, Skeleton, Table, Td, Th, useToast,
} from './ui'

function ExpiryField({ label, choice, date, error, onChoice, onDate, hint }: { label: string; choice: string; date: string; error?: string; onChoice: (v: string) => void; onDate: (v: string) => void; hint: string }) {
  const [today] = useState(() => localDate(Date.now()))
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={label} hint={hint}>
        {(p) => <Select {...p} value={choice} onChange={(e) => onChoice(e.target.value)}>{EXPIRY_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>}
      </Field>
      {choice === 'date' && (
        <Field label="Last day" error={error} hint="It works until the end of that day.">
          {(p) => <Input {...p} invalid={p.invalid} type="date" min={today} value={date} onChange={(e) => onDate(e.target.value)} />}
        </Field>
      )}
    </div>
  )
}

/** Moves the end of a key. The way to replace one without locking anybody out. */
function ChangeExpiry({ k, routeId, onClose }: { k: ApiKey; routeId: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [choice, setChoice] = useState(k.expires_at ? 'date' : '7')
  const [date, setDate] = useState(k.expires_at ? localDate(Date.parse(k.expires_at)) : '')
  const [err, setErr] = useState('')
  const save = useMutation({
    mutationFn: (at: string | null) => api.setKeyExpiry(k.id, at),
    onSuccess: (_d, at) => {
      qc.invalidateQueries({ queryKey: ['keys', routeId] })
      toast(at ? `"${k.name}" works until ${new Date(at).toLocaleDateString()}` : `"${k.name}" no longer expires`)
      onClose()
    },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    const r = expiryTime(choice, date, Date.now())
    if ('error' in r) return setErr(r.error)
    setErr('')
    save.mutate(r.at)
  }
  return (
    <Modal title="When should it stop working?" description={<>To replace <span className="font-semibold text-fg">{k.name}</span> calmly, make a new key, give this one a last day, and move your callers over in between.</>} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-5">
        {save.error && <ErrorState message={save.error.message} compact />}
        <ExpiryField label="Expires" choice={choice} date={date} error={err} onChoice={setChoice} onDate={setDate} hint="Afterwards callers get 401." />
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  )
}

function CreateKey({ route, onClose, onSecret }: { route: Route; onClose: () => void; onSecret: (s: string) => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState('')
  const [rpm, setRpm] = useState('')
  const [choice, setChoice] = useState('')
  const [date, setDate] = useState('')
  const [err, setErr] = useState<{ name?: string; rpm?: string; expiry?: string }>({})
  const create = useMutation({
    mutationFn: async (expires_at: string | null) => {
      // Pass the raw key to the dialog and keep it out of the mutation/query cache.
      const { key, ...created } = await api.createKey(route.id, {
        name: name.trim(),
        ...(rpm.trim() ? { rate_limit_rpm: Number(rpm) } : {}),
        expires_at,
      })
      onSecret(key ?? '')
      return created
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['keys', route.id] })
      qc.invalidateQueries({ queryKey: ['overview'] })
      toast('API key created')
      onClose()
    },
  })
  function submit(e: FormEvent) {
    e.preventDefault()
    const er: typeof err = {}
    if (!name.trim() || name.trim().length > 100) er.name = 'Give the key a name, up to 100 characters.'
    if (rpm.trim()) {
      const n = Number(rpm)
      if (!Number.isInteger(n) || n < 1 || n > 1000000) er.rpm = 'Use a whole number from 1 to 1,000,000, or leave it empty.'
    }
    const exp = expiryTime(choice, date, Date.now())
    if ('error' in exp) er.expiry = exp.error
    setErr(er)
    if (!('error' in exp) && !Object.keys(er).length) create.mutate(exp.at)
  }
  return (
    <Modal title="New API key" description={<>For <span className="font-mono text-fg">{route.path_prefix}</span>. You see the full key once, right after you create it.</>} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {create.error && <ErrorState message={create.error.message} compact />}
        <Field label="Name" error={err.name} hint="Who or what uses this key, such as a customer or an app.">
          {(p) => <Input {...p} invalid={p.invalid} data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme mobile app" />}
        </Field>
        <Field label="Requests per minute" error={err.rpm} hint={`Optional. Leave empty to use the door's ${route.rate_limit_rpm}/min.`}>
          {(p) => <Input {...p} invalid={p.invalid} inputMode="numeric" className="num" value={rpm} onChange={(e) => setRpm(e.target.value)} />}
        </Field>
        <ExpiryField label="Expires" choice={choice} date={date} error={err.expiry} onChoice={setChoice} onDate={setDate} hint="You can change this later." />
        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={create.isPending}>{create.isPending ? 'Creating…' : 'Create key'}</Button>
        </div>
      </form>
    </Modal>
  )
}

function KeyStatus({ k, now }: { k: ApiKey; now: number }) {
  const state = keyState(k, now)
  if (state === 'revoked') return <Badge tone="neutral" dot>Revoked</Badge>
  if (state === 'expired') return <Badge tone="danger" dot>Expired</Badge>
  if (state === 'ending') return <Badge tone="warning" dot>{timeLeft(k.expires_at!, now)} left</Badge>
  return <Badge tone="success" dot>Active</Badge>
}

const until = (k: ApiKey) => (k.expires_at ? new Date(k.expires_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never')

/** Key list, create (one-time raw key dialog) and revoke for one route. */
export function KeyManager({ route }: { route: Route }) {
  const qc = useQueryClient()
  const toast = useToast()
  const now = useNow()
  const keys = useQuery({ queryKey: ['keys', route.id], queryFn: () => api.listKeys(route.id) })
  const [creating, setCreating] = useState(false)
  const [revoking, setRevoking] = useState<ApiKey | null>(null)
  const [expiring, setExpiring] = useState<ApiKey | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const revoke = useMutation({
    mutationFn: (k: ApiKey) => api.revokeKey(k.id),
    onSuccess: (_d, k) => {
      qc.invalidateQueries({ queryKey: ['keys', route.id] })
      qc.invalidateQueries({ queryKey: ['overview'] })
      setRevoking(null)
      toast(`Revoked "${k.name}"`)
    },
  })
  const limit = (k: ApiKey) => (k.rate_limit_rpm ? `${k.rate_limit_rpm}/min` : `${route.rate_limit_rpm}/min (door)`)
  const over = (k: ApiKey) => ['revoked', 'expired'].includes(keyState(k, now))
  const actions = (k: ApiKey) => !over(k) && (
    <div className="flex justify-end gap-2">
      <Button variant="secondary" size="sm" icon={<CalendarClock className="size-4" aria-hidden />} aria-label={`Expiry of ${k.name}`} onClick={() => setExpiring(k)}>Expiry</Button>
      <Button variant="secondary" size="sm" icon={<Ban className="size-4" aria-hidden />} aria-label={`Revoke ${k.name}`} className="!text-danger" onClick={() => { revoke.reset(); setRevoking(k) }}>
        Revoke
      </Button>
    </div>
  )
  const newBtn = <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setCreating(true)}>New key</Button>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">Callers send a key in the <code className="font-mono text-sm text-fg">X-API-Key</code> header. We keep a hash and the first few characters, never the key.</p>
        {!!keys.data?.length && newBtn}
      </div>
      {keys.isPending && <div className="space-y-2" role="status" aria-label="Loading keys">{[0, 1].map((i) => <Skeleton key={i} className="h-14" />)}</div>}
      {keys.error && <ErrorState message={keys.error.message} onRetry={() => keys.refetch()} />}
      {keys.data?.length === 0 && <EmptyState title="Nobody holds a key to this door yet." hint="Create one for each customer or app, so you can take back just that one." action={newBtn} />}
      {!!keys.data?.length && (
        <>
          <Card className="hidden py-2 md:block">
            <Table caption={`API keys for ${route.path_prefix}`}>
              <thead><tr><Th>Name</Th><Th>Key</Th><Th>Last used</Th><Th>Limit</Th><Th>Expires</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {keys.data.map((k) => (
                  <tr key={k.id} className={over(k) ? 'text-muted' : ''}>
                    <Td className="font-medium">{k.name}</Td>
                    <Td><code className="rounded-sm bg-surface-2 px-2 py-1 font-mono text-[13px]">{k.key_prefix}…</code></Td>
                    <Td className="text-muted" title={k.last_used_at ? new Date(k.last_used_at).toLocaleString() : undefined}>{relTime(k.last_used_at, now)}</Td>
                    <Td className="num text-muted">{limit(k)}</Td>
                    <Td className="whitespace-nowrap text-muted" title={k.expires_at ? new Date(k.expires_at).toLocaleString() : undefined}>{until(k)}</Td>
                    <Td><KeyStatus k={k} now={now} /></Td>
                    <Td>{actions(k)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <ul className="space-y-3 md:hidden">
            {keys.data.map((k) => (
              <li key={k.id}>
                <Card className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className={over(k) ? 'truncate font-medium text-muted' : 'truncate font-medium'}>{k.name}</div>
                      <code className="font-mono text-[13px] text-muted">{k.key_prefix}…</code>
                    </div>
                    <KeyStatus k={k} now={now} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                    <span>Last used {relTime(k.last_used_at, now)} · <span className="num">{limit(k)}</span>{k.expires_at && <> · Until {until(k)}</>}</span>
                    {actions(k)}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
      {creating && <CreateKey route={route} onClose={() => setCreating(false)} onSecret={setSecret} />}
      {expiring && <ChangeExpiry k={expiring} routeId={route.id} onClose={() => setExpiring(null)} />}
      {revoking && (
        <ConfirmDialog
          title="Revoke key"
          message={`Revoke "${revoking.name}"? Clients using it get 401 right away. This cannot be undone.`}
          confirmLabel="Revoke key"
          busy={revoke.isPending}
          error={revoke.error?.message}
          onConfirm={() => revoke.mutate(revoking)}
          onCancel={() => setRevoking(null)}
        />
      )}
      {secret && <SecretDialog title="API key created" secretLabel="API key" secret={secret} onClose={() => setSecret(null)} />}
    </div>
  )
}
