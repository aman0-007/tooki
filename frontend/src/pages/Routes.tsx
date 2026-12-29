import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { DoorOpen, MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { api, type Route } from '../api/client'
import { Door } from '../components/Door'
import { gatewayUrl } from '../components/gateway'
import { RouteForm } from '../components/RouteForm'
import { Button, ConfirmDialog, EmptyState, ErrorState, Input, Menu, PageHeader, SecretDialog, Skeleton } from '../components/ui'
import { useRouteActions } from '../lib/routeActions'
import { useTitle } from '../lib/title'

export default function RoutesPage() {
  useTitle('Doors')
  const nav = useNavigate()
  const me = useQuery({ queryKey: ['me'], queryFn: api.me })
  // Breaker states change on their own, so keep the list fresh.
  const routes = useQuery({ queryKey: ['routes'], queryFn: api.listRoutes, refetchInterval: 15_000 })
  const [editing, setEditing] = useState<Route | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Route | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [find, setFind] = useState('')
  const { toggle, del } = useRouteActions(() => setDeleting(null))
  const slug = me.data?.workspace_slug ?? ''
  const q = find.trim().toLowerCase()
  const shown = routes.data?.filter((r) => r.path_prefix.toLowerCase().includes(q) || r.target_url.toLowerCase().includes(q)) ?? []

  const menu = (r: Route) => (
    <Menu
      label={`Actions for ${r.path_prefix}`}
      trigger={<MoreHorizontal className="size-5" aria-hidden />}
      items={[
        { label: 'Look inside', icon: <DoorOpen className="size-4" aria-hidden />, onSelect: () => nav(`/app/routes/${r.id}/overview`) },
        { label: 'Edit', icon: <Pencil className="size-4" aria-hidden />, onSelect: () => setEditing(r) },
        { label: r.is_active ? 'Shut this door' : 'Open this door', icon: <Power className="size-4" aria-hidden />, onSelect: () => toggle.mutate(r) },
        { label: 'Delete', icon: <Trash2 className="size-4" aria-hidden />, danger: true, onSelect: () => { del.reset(); setDeleting(r) } },
      ]}
    />
  )
  const newBtn = <Button icon={<Plus className="size-5" aria-hidden />} onClick={() => setEditing('new')}>New door</Button>

  return (
    <div>
      <PageHeader title="Doors" subtitle="Each door is one path in your workspace, with a backend behind it and its own limits." actions={!!routes.data?.length && newBtn} />
      {routes.isPending && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading doors">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="door h-80" />)}</div>}
      {routes.error && !routes.data && <ErrorState message={routes.error.message} onRetry={() => routes.refetch()} />}
      {routes.data?.length === 0 && <EmptyState title="There is no door here yet." hint="Create one, point it at your backend, and callers can start knocking." action={newBtn} />}
      {!!routes.data?.length && (
        <>
          {routes.data.length > 8 && <Input type="search" aria-label="Find a door" placeholder="Find a door by path or backend" value={find} onChange={(e) => setFind(e.target.value)} className="mb-5 max-w-sm" />}
          {shown.length === 0 && <p className="text-muted">No door matches “{find}”.</p>}
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((r) => <li key={r.id} className="min-w-0"><Door route={r} index={routes.data.indexOf(r)} url={gatewayUrl(slug, r.path_prefix)} menu={menu(r)} /></li>)}
          </ul>
        </>
      )}
      {editing && <RouteForm route={editing === 'new' ? undefined : editing} slug={slug} onClose={() => setEditing(null)} onSecret={setSecret} />}
      {deleting && (
        <ConfirmDialog
          title="Delete this door?"
          message={`${deleting.path_prefix} and all its keys stop working right away. This cannot be undone.`}
          confirmLabel="Delete door"
          busy={del.isPending}
          error={del.error?.message}
          onConfirm={() => del.mutate(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
      {secret && <SecretDialog title="Your door is up" secretLabel="upstream secret" note="Your backend gets it with every request, in the X-Gateway-Secret header. Check it there, so nobody can walk around the gateway." secret={secret} onClose={() => setSecret(null)} />}
    </div>
  )
}
