import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import { api, type Route } from '../api/client'
import { gatewayUrl } from '../components/gateway'
import { KeyManager } from '../components/KeyManager'
import { LogStream } from '../components/LogList'
import { DoorBadge, RouteForm } from '../components/RouteForm'
import { RouteOverview } from '../components/RouteOverview'
import { TestPanel } from '../components/TestPanel'
import { Button, buttonClass, ConfirmDialog, CopyButton, EmptyState, ErrorState, Skeleton, Switch, TabBar, tabLinkClass } from '../components/ui'
import { doorState } from '../lib/door'
import { useLogStream } from '../lib/logs'
import { markLogsSeen } from '../lib/onboarding'
import { useRouteActions } from '../lib/routeActions'
import { useTitle } from '../lib/title'

const tabs = [
  { to: 'overview', label: 'Overview' },
  { to: 'keys', label: 'Keys' },
  { to: 'logs', label: 'Log' },
  { to: 'test', label: 'Try it' },
] as const

function RouteLogs({ route }: { route: Route }) {
  const stream = useLogStream(route.id)
  const any = stream.rows.length > 0
  useEffect(() => {
    if (any) markLogsSeen()
  }, [any])
  return <LogStream stream={stream} empty={{ title: 'Nobody has knocked here yet.', action: <Link to={`/app/routes/${route.id}/test`} className={buttonClass('secondary')}>Try it yourself</Link> }} />
}

export default function RouteDetail() {
  const { id, tab } = useParams()
  const nav = useNavigate()
  const me = useQuery({ queryKey: ['me'], queryFn: api.me })
  const routes = useQuery({ queryKey: ['routes'], queryFn: api.listRoutes, refetchInterval: 15_000 })
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { toggle, del } = useRouteActions(() => nav('/app/routes', { replace: true }))
  const route = routes.data?.find((r) => r.id === id)
  useTitle(route ? `${route.path_prefix} · ${tabs.find((t) => t.to === tab)?.label ?? ''}` : 'Door')

  if (tab && !tabs.some((t) => t.to === tab)) return <Navigate to={`/app/routes/${id}/overview`} replace />
  const slug = me.data?.workspace_slug ?? ''
  const url = route ? gatewayUrl(slug, route.path_prefix) : ''
  const state = route && doorState(route)

  return (
    <div>
      <Link to="/app/routes" className={buttonClass('ghost', 'sm', '-ml-3.5')}><ArrowLeft className="size-4" aria-hidden /> All doors</Link>
      {routes.isPending && <div className="mt-3 space-y-3" role="status" aria-label="Loading door"><Skeleton className="h-14 w-64" /><Skeleton className="h-64" /></div>}
      {routes.error && !routes.data && <ErrorState message={routes.error.message} onRetry={() => routes.refetch()} />}
      {routes.data && !route && <div className="mt-3"><EmptyState title="There is no door here. It may have been deleted." action={<Link className={buttonClass('secondary')} to="/app/routes">Back to doors</Link>} /></div>}
      {route && state && (
        <>
          <header className="mt-2 mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <h1 className="font-mono text-3xl font-semibold break-all sm:text-[42px]">{route.path_prefix}</h1>
              <div className="mt-3 flex min-w-0 items-center gap-2">
                <DoorBadge route={route} />
                <code className="min-w-0 truncate font-mono text-sm text-muted" title={url}>{url}</code>
                <CopyButton text={url} iconOnly variant="ghost" label="Copy the address" />
              </div>
              {state.word !== 'Open' && <p className="mt-1 text-muted">{state.hint}</p>}
            </div>
            <div className="flex items-center gap-2">
              <span className="mr-2 inline-flex items-center gap-2.5 font-semibold">
                <Switch checked={route.is_active} disabled={toggle.isPending} onChange={() => toggle.mutate(route)} label="Door open" />
                <span aria-hidden>{route.is_active ? 'Open' : 'Shut'}</span>
              </span>
              <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>Edit</Button>
              <Button variant="ghost" size="icon" aria-label="Delete this door" className="hover:!text-danger" onClick={() => { del.reset(); setDeleting(true) }}><Trash2 className="size-5" /></Button>
            </div>
          </header>

          <TabBar label="Sections of this door">
            {tabs.map((t) => <NavLink key={t.to} to={`/app/routes/${route.id}/${t.to}`} className={({ isActive }) => tabLinkClass(isActive)}>{t.label}</NavLink>)}
          </TabBar>

          <div className="mt-5">
            {tab === 'overview' && <RouteOverview key={route.id} route={route} />}
            {tab === 'keys' && <KeyManager key={route.id} route={route} />}
            {tab === 'logs' && <RouteLogs key={route.id} route={route} />}
            {tab === 'test' && slug && <TestPanel key={route.id} route={route} slug={slug} />}
          </div>

          {editing && <RouteForm route={route} slug={slug} onClose={() => setEditing(false)} />}
          {deleting && (
            <ConfirmDialog
              title="Delete this door?"
              message={`${route.path_prefix} and all its keys stop working right away. This cannot be undone.`}
              confirmLabel="Delete door"
              busy={del.isPending}
              error={del.error?.message}
              onConfirm={() => del.mutate(route)}
              onCancel={() => setDeleting(false)}
            />
          )}
        </>
      )}
    </div>
  )
}
