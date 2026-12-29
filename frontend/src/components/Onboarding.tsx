import { Link } from 'react-router-dom'
import { Check, X } from 'lucide-react'
import { useOnboarding, type Step } from '../lib/onboarding'
import { Bird, Doorway } from './Bird'
import { gatewayUrl } from './gateway'
import { Button, buttonClass, CodeBlock, cx } from './ui'

function StepMarker({ s, next }: { s: Step; next: boolean }) {
  return s.done
    ? <span className="grid size-12 shrink-0 place-items-center rounded-full bg-success-soft text-success"><Check className="size-6" strokeWidth={3} aria-hidden /><span className="sr-only">Done:</span></span>
    : <span className={cx('font-display num grid size-12 shrink-0 place-items-center rounded-full text-xl', next ? 'bg-sun text-[#3b0f1e]' : 'bg-surface-2 text-muted')}>{s.n}</span>
}

function curlFor(slug: string, prefix: string) {
  return `curl -i ${gatewayUrl(slug, prefix)} \\\n  -H "X-API-Key: YOUR_API_KEY"`
}

/** Full checklist for /app/getting-started. */
export function GettingStartedSteps({ o }: { o: ReturnType<typeof useOnboarding> }) {
  const next = o.steps.find((s) => !s.done)
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <ol className="space-y-3">
        {o.steps.map((s) => (
          <li key={s.n} className="rounded-lg bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 sm:flex-nowrap">
              <StepMarker s={s} next={s === next} />
              <div className="min-w-0 flex-1 basis-52">
                <h2 className={cx('text-lg font-semibold', s.done && 'text-muted')}>{s.title}</h2>
                <p className="text-muted">{s.text}</p>
              </div>
              <Link to={s.to} className={buttonClass(s === next ? 'primary' : 'secondary', 'sm')}>{s.done ? 'Open' : s.cta}</Link>
            </div>
            {s.n === 3 && o.first && <CodeBlock className="mt-5" variants={[{ label: 'curl', code: curlFor(o.slug, o.first.path_prefix) }]} title="Put your key in place of YOUR_API_KEY" />}
          </li>
        ))}
      </ol>
      <div className="on-ink rounded-lg bg-ink p-7 text-center text-on-ink">
        <Bird crest={o.doneCount / o.steps.length} className="mx-auto h-44" />
        <p className="font-display mt-5 text-3xl text-sun">{o.doneCount} of {o.steps.length}</p>
        <p className="mt-2 text-on-ink-muted">{o.finished ? 'All set. Give each customer their own key and let them knock.' : 'The crest goes up with every step.'}</p>
      </div>
    </div>
  )
}

/** Compact card on the lookout until setup is finished or dismissed. */
export function OnboardingCard() {
  const o = useOnboarding()
  if (o.loading || o.error || o.finished || o.dismissed) return null
  const next = o.steps.find((s) => !s.done)!
  return (
    <section aria-label="Set up" className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-lg bg-surface p-5 sm:p-6">
      <Doorway crest={o.doneCount / o.steps.length} className="h-24 w-24" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm text-muted">Step {next.n} of {o.steps.length}</p>
        <p className="text-lg font-semibold">{next.title}</p>
        <p className="text-muted">{next.text}</p>
      </div>
      <div className="flex items-center gap-1">
        <Link to={next.to} className={buttonClass('primary')}>{next.cta}</Link>
        <Link to="/app/getting-started" className={buttonClass('ghost')}>All steps</Link>
        <Button variant="ghost" size="icon" aria-label="Hide the setup steps" onClick={o.dismiss}><X className="size-5" /></Button>
      </div>
    </section>
  )
}
