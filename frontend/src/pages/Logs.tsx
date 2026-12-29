import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { LogStream } from '../components/LogList'
import { buttonClass, Card, CardHeader, ErrorState, PageHeader, Skeleton } from '../components/ui'
import { useLogStream } from '../lib/logs'
import { markLogsSeen } from '../lib/onboarding'
import { useTitle } from '../lib/title'

function TopIps() {
  const q = useQuery({ queryKey: ['top-ips'], queryFn: () => api.topLimitedIps('24h'), refetchInterval: 30_000 })
  return (
    <Card>
      <CardHeader title="Knocking too often" subtitle="The addresses that got the most 429s in the last 24 hours." />
      <div className="p-5 pt-4 sm:px-7 sm:pb-6">
        {q.isPending ? <Skeleton className="h-12 !bg-surface-2" /> : q.error ? (
          <ErrorState message={q.error.message} onRetry={() => q.refetch()} compact />
        ) : !q.data?.ips?.length ? (
          <p className="text-muted">Nobody. Everyone is keeping to their limit.</p>
        ) : (
          <ol className="grid gap-x-10 sm:grid-cols-2">
            {q.data.ips.map((i) => (
              <li key={i.ip} className="flex min-h-10 items-center justify-between gap-3">
                <span className="truncate font-mono text-sm">{i.ip}</span>
                <span className="num text-muted">{i.count?.toLocaleString()} times</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  )
}

export default function LogsPage() {
  useTitle('Live log')
  const stream = useLogStream()
  const any = stream.rows.length > 0
  useEffect(() => {
    if (any) markLogsSeen()
  }, [any])
  return (
    <div className="space-y-5">
      <PageHeader title="Live log" subtitle="Every request to your doors, as it happens. Query strings are never kept." />
      <LogStream stream={stream} empty={{ title: 'Quiet so far.', action: <Link to="/app/routes" className={buttonClass('secondary')}>Go to your doors</Link> }} />
      <TopIps />
    </div>
  )
}
