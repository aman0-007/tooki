import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import { gatewayUrl } from '../components/gateway'
import { KeyManager } from '../components/KeyManager'
import { buttonClass, Card, CopyButton, EmptyState, ErrorState, Field, PageHeader, Select, Skeleton } from '../components/ui'
import { useTitle } from '../lib/title'

export default function KeysPage() {
  useTitle('Keys')
  const me = useQuery({ queryKey: ['me'], queryFn: api.me })
  const routes = useQuery({ queryKey: ['routes'], queryFn: api.listRoutes })
  const [picked, setPicked] = useState('')
  const route = routes.data?.find((r) => r.id === picked) ?? routes.data?.[0]
  const url = route && me.data ? gatewayUrl(me.data.workspace_slug, route.path_prefix) : ''

  return (
    <div>
      <PageHeader title="Keys" subtitle="A key opens exactly one door. Give every customer or app its own." />
      {routes.isPending && <Skeleton className="h-28" />}
      {routes.error && !routes.data && <ErrorState message={routes.error.message} onRetry={() => routes.refetch()} />}
      {routes.data?.length === 0 && <EmptyState title="No door, no key." hint="Keys belong to a door, so put one up first." action={<Link to="/app/routes" className={buttonClass('primary')}>Go to doors</Link>} />}
      {route && (
        <div className="space-y-6">
          <Card className="grid gap-5 p-5 sm:p-7 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <Field label="Door">
              {(p) => (
                <Select {...p} value={route.id} onChange={(e) => setPicked(e.target.value)} className="font-mono sm:text-sm">
                  {routes.data!.map((r) => <option key={r.id} value={r.id}>{r.path_prefix}</option>)}
                </Select>
              )}
            </Field>
            {url && (
              <div className="min-w-0">
                <p className="mb-1.5 text-[15px] font-semibold">Its address</p>
                <div className="flex items-center gap-1">
                  <code className="min-w-0 flex-1 truncate rounded-md bg-surface-2 px-4 py-3 font-mono text-sm" title={url}>{url}</code>
                  <CopyButton text={url} iconOnly variant="ghost" label="Copy the address" />
                </div>
              </div>
            )}
          </Card>
          <KeyManager key={route.id} route={route} />
        </div>
      )}
    </div>
  )
}
