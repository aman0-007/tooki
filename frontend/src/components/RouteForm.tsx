import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Route } from '../api/client'
import { doorState } from '../lib/door'
import { routeBody, routeChanges, routeFields, validateRoute, type RouteFields } from '../lib/route'
import { Badge, Button, ErrorState, Field, Input, Modal, useToast } from './ui'

/** Create or edit a route. A new route's one-time upstream secret goes to `onSecret`, never to the query cache. */
export function RouteForm({ route, slug, onClose, onSecret }: { route?: Route; slug: string; onClose: () => void; onSecret?: (s: string) => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [before] = useState(route)
  const [f, setF] = useState(() => routeFields(route))
  const [errs, setErrs] = useState<ReturnType<typeof validateRoute>>({})
  const set = (k: keyof RouteFields) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value })
    if (errs[k]) setErrs({ ...errs, [k]: undefined })
  }

  const save = useMutation({
    mutationFn: async () => {
      if (before) {
        const changes = routeChanges(before, f)
        if (Object.keys(changes).length) await api.updateRoute(before.id, changes)
        return
      }
      const created = await api.createRoute({ ...routeBody(f), is_active: true })
      if (created.upstream_secret) onSecret?.(created.upstream_secret)
    },
    onSuccess: () => {
      for (const k of ['routes', 'overview', 'latency']) qc.invalidateQueries({ queryKey: [k] })
      toast(before ? 'Door saved' : 'Door created')
      onClose()
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const er = validateRoute(f)
    setErrs(er)
    if (!Object.keys(er).length) save.mutate()
  }

  const text = (k: keyof RouteFields, label: string, hint: ReactNode, placeholder?: string, first?: boolean) => (
    <Field label={label} error={errs[k]} hint={hint}>
      {(p) => <Input {...p} invalid={p.invalid} mono value={f[k]} onChange={set(k)} placeholder={placeholder} autoCapitalize="none" autoComplete="off" spellCheck={false} data-autofocus={first || undefined} />}
    </Field>
  )
  const num = (k: keyof RouteFields, label: string, hint: string) => (
    <Field label={label} error={errs[k]} hint={hint}>
      {(p) => <Input {...p} invalid={p.invalid} inputMode="numeric" className="num" value={f[k]} onChange={set(k)} />}
    </Field>
  )
  return (
    <Modal title={before ? 'Edit door' : 'New door'} description="A door (a route) sends one path in your workspace to the backend behind it." onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-5">
        {save.error && <ErrorState message={save.error.message} compact />}
        {text('path_prefix', 'Path', <>Clients call <span className="font-mono break-all text-fg">/{slug || 'your-slug'}{f.path_prefix.trim() || '/orders'}/…</span></>, '/orders', true)}
        {text('target_url', 'Backend URL', 'Private and internal addresses are refused.', 'https://api.example.com')}
        <fieldset className="grid gap-5 rounded-md bg-surface-2 p-5 sm:grid-cols-2">
          <legend className="sr-only">Limits</legend>
          {num('rate_limit_rpm', 'Requests per minute', 'For each key. A key can have its own.')}
          {num('cache_ttl_sec', 'Cache answers for (seconds)', '0 turns caching off.')}
          {num('max_concurrent', 'At the same time', 'More than this get 503.')}
          {num('timeout_ms', 'Wait at most (ms)', 'Then the caller gets 504.')}
        </fieldset>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>{save.isPending ? 'Saving…' : before ? 'Save changes' : 'Create door'}</Button>
        </div>
      </form>
    </Modal>
  )
}

export function DoorBadge({ route }: { route: Route }) {
  const s = doorState(route)
  return <Badge tone={s.tone} dot>{s.word}</Badge>
}
