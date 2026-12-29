import { GettingStartedSteps } from '../components/Onboarding'
import { ErrorState, PageHeader, Skeleton } from '../components/ui'
import { useOnboarding } from '../lib/onboarding'
import { useTitle } from '../lib/title'

export default function GettingStarted() {
  useTitle('Set up')
  const o = useOnboarding({ always: true })
  return (
    <div>
      <PageHeader title={o.finished ? 'You’re set up' : 'Four steps to a guarded API'} subtitle="Each step ticks itself off as soon as it happens." />
      {o.loading ? (
        <div className="space-y-3" role="status" aria-label="Loading progress">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
      ) : o.error ? <ErrorState message={o.error.message} onRetry={o.retry} /> : <GettingStartedSteps o={o} />}
    </div>
  )
}
