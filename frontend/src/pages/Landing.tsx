import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Moon, Sun } from 'lucide-react'
import Logo, { Bird, type Mood } from '../components/Bird'
import { gatewayUrl } from '../components/gateway'
import { buttonClass, CodeBlock, cx, useTheme } from '../components/ui'
import { useTitle } from '../lib/title'

const DOCS_URL = import.meta.env.VITE_DOCS_URL || '/docs'
const GITHUB_URL = import.meta.env.VITE_GITHUB_URL
const URL = gatewayUrl('acme', '/orders')

/* ---------- The knocker: pick a caller, see what the bird does ---------- */

type Knock = { id: string; label: string; status: string; body: string; crest: number; mood: Mood; note: string; in: boolean }
const KNOCKS: Knock[] = [
  { id: 'good', label: 'A good key', status: '200 OK', body: '[{"id": 1042, "item": "millet, 2 kg"}]', crest: 0.1, mood: 'calm', note: 'In you go. The backend answered.', in: true },
  { id: 'none', label: 'No key', status: '401 Unauthorized', body: '{"error": "invalid or missing API key"}', crest: 1, mood: 'alert', note: 'Turned away. Your backend never heard about it.', in: false },
  { id: 'wrong', label: 'Key to another door', status: '403 Forbidden', body: '{"error": "API key is not valid for this route"}', crest: 0.85, mood: 'alert', note: 'A real key, but it opens a different door.', in: false },
  { id: 'fast', label: '61st knock this minute', status: '429 Too Many Requests', body: '{"error": "rate limit exceeded"}', crest: 0.75, mood: 'calm', note: 'Told to come back in 12 seconds (Retry-After: 12).', in: false },
  { id: 'down', label: 'Backend is down', status: '503 Service Unavailable', body: '{"error": "upstream circuit open"}', crest: 1, mood: 'alert', note: 'It failed too often, so calls to it are on hold.', in: false },
]

function Knocker() {
  const [k, setK] = useState<Knock | null>(null)
  const [n, setN] = useState(0)
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="on-ink arch relative bg-ink px-6 pt-14 pb-6 text-on-ink sm:px-8">
        <div key={n} className={n ? (k?.in ? 'bird-hop' : 'bird-shake') : undefined}>
          <Bird crest={k?.crest ?? 0.5} mood={k?.mood ?? 'calm'} title="Tooki, a cockatoo with a keyhole for a beak" className="mx-auto h-56 sm:h-64" />
        </div>
        <div aria-live="polite" className="mt-5 min-h-29 rounded-[20px] bg-ink-2 p-4">
          {k ? (
            <>
              <p className={cx('font-mono text-[15px] font-semibold', k.in ? 'text-[#8edac9]' : 'text-sun')}>{k.status}</p>
              <p className="mt-1 font-mono text-[13px] break-words text-on-ink-muted">{k.body}</p>
              <p className="mt-2 text-[15px]">{k.note}</p>
            </>
          ) : <p className="grid min-h-21 place-items-center text-center text-on-ink-muted">Someone is about to knock. Pick who.</p>}
        </div>
        <div role="group" aria-label="Who is knocking?" className="mt-4 flex flex-wrap justify-center gap-2">
          {KNOCKS.map((x) => (
            <button key={x.id} type="button" aria-pressed={x === k} onClick={() => { setK(x); setN(n + 1) }}
              className={cx('min-h-10 cursor-pointer rounded-full px-4 text-[15px] font-semibold transition active:scale-95', x === k ? 'bg-sun text-[#3b0f1e]' : 'bg-ink-2 text-on-ink hover:brightness-125')}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-center text-sm text-muted">A demo. The answers are the gateway’s own, but nothing is sent.</p>
    </div>
  )
}

/* ---------- The latches ---------- */

const LATCHES: { name: string; text: string; code: string; tint: string }[] = [
  { name: 'Key', text: 'Each caller has their own key, and a key opens one door. Take one back and only that caller is out.', code: '401, 403', tint: 'tint-3' },
  { name: 'Pace', text: 'A sliding one-minute limit per key. Too fast gets a clear “come back in 12 seconds”, not a slow timeout.', code: '429', tint: 'tint-1' },
  { name: 'Memory', text: 'Answers that are safe to share are kept for as long as you say, so the same question is asked once.', code: 'X-Cache: HIT', tint: 'tint-2' },
  { name: 'Crowd', text: 'Only so many callers inside at once. One slow backend cannot hold up the other doors.', code: '503', tint: 'tint-0' },
  { name: 'Fuse', text: 'When a backend keeps failing, calls to it stop for a while. Then a few are let through to see if it is back.', code: '503', tint: 'tint-3' },
]

const Bolt = ({ open, className }: { open?: boolean; className?: string }) => (
  <span aria-hidden className={cx('relative h-9 w-20 shrink-0 rounded-full bg-[#3b0f1e]', className)}><span className={cx('absolute top-1.5 left-1.5 h-6 w-9 rounded-full bg-[#fff7f2] transition-transform duration-300', !open && 'translate-x-8 sm:group-hover:translate-x-0')} /></span>
)

/** On a phone the latches are a stack, and sliding one open shows what it does. From sm up all of it is visible. */
function Latches() {
  const [open, setOpen] = useState(0)
  return (
    <ol className="mt-8 space-y-2 sm:mt-10 sm:space-y-3">
      {LATCHES.map((l, i) => (
        <li key={l.name} className={cx('group items-center gap-x-8 rounded-[22px] text-[#3b0f1e] sm:grid sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:rounded-lg sm:p-7', l.tint)}>
          <h3 className="font-display hidden text-3xl sm:block">{l.name}</h3>
          <h3 className="sm:hidden">
            <button type="button" aria-expanded={open === i} aria-controls={`latch-${i}`} onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full cursor-pointer items-center gap-3 rounded-[22px] py-3 pr-3 pl-5 text-left">
              <span className="font-display mr-auto text-2xl">{l.name}</span>
              <span className="font-mono text-[13px] font-semibold whitespace-nowrap max-[359px]:hidden">{l.code}</span>
              <Bolt open={open === i} className="scale-90" />
            </button>
          </h3>
          <div id={`latch-${i}`} className={cx('grid transition-[grid-template-rows,visibility] duration-300 sm:visible sm:block', open === i ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]')}>
            <p className="max-w-xl overflow-hidden text-lg leading-snug max-sm:px-5"><span className="block max-sm:pb-5">{l.text}</span></p>
          </div>
          <div className="hidden items-center justify-end gap-4 sm:flex sm:w-60">
            <span className="font-mono text-sm font-semibold whitespace-nowrap">{l.code}</span>
            <Bolt />
          </div>
        </li>
      ))}
    </ol>
  )
}

const curl = `curl -i ${URL} \\
  -H "X-API-Key: YOUR_API_KEY"`
const js = `const res = await fetch("${URL}", {
  headers: { "X-API-Key": process.env.TOOKI_KEY },
})
if (res.status === 429) {
  const wait = Number(res.headers.get("Retry-After"))
  // wait that many seconds, then try again
}`

const Section = ({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) => (
  <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-6 pt-20 sm:pt-28">
    <h2 id={`${id}-h`} className="font-display max-w-3xl text-4xl sm:text-[56px]">{title}</h2>
    {lead && <p className="mt-5 max-w-2xl text-lg text-muted">{lead}</p>}
    {children}
  </section>
)

/** Set on the public website, which has no gateway behind it: nothing to log in to, so links go to the repository. */
export type Site = { repo: string; start: string; api: string; preview: ReactNode }

export default function Landing({ site, signupOpen = true }: { site?: Site; signupOpen?: boolean }) {
  const docs = site?.api ?? DOCS_URL
  const github = site?.repo ?? GITHUB_URL
  const start = (label: string, cls: string) => site ? <a href={site.start} className={cls}>{label}</a> : <Link to={signupOpen ? '/signup' : '/login'} className={cls}>{signupOpen ? label : 'Go to your doors'}</Link>
  useTitle('')
  const { dark, toggle } = useTheme()
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8">
      <a href="#top" className="sr-only z-[80] rounded-full bg-sun px-4 py-2 font-semibold text-[#3b0f1e] focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <header className="flex h-20 items-center gap-1 sm:h-24">
        <Link to="/" aria-label="Tooki home" className="mr-auto rounded-md"><Logo size={44} /></Link>
        <span className="hidden sm:block"><a href={docs} className={buttonClass('ghost')}>API reference</a></span>
        <button type="button" onClick={toggle} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} className="grid size-11 cursor-pointer place-items-center rounded-full text-muted hover:bg-surface hover:text-fg">{dark ? <Sun className="size-5" /> : <Moon className="size-5" />}</button>
        {site ? <a href={site.repo} className={buttonClass('secondary')}>GitHub</a> : <Link to="/login" className={buttonClass('secondary')}>Log in</Link>}
      </header>

      <main id="top">
        <section aria-labelledby="hero-h" className="grid items-center gap-x-12 gap-y-12 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div>
            <h1 id="hero-h" className="font-display text-[clamp(2.75rem,8.5vw,6rem)] !leading-[0.98]">Nobody walks into your API</h1>
            <p className="mt-7 max-w-xl text-xl leading-relaxed text-muted">
              Tooki is an API gateway you run yourself. It stands at the door, checks every caller’s key, slows down the pushy ones and tells you who came.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              {start('Put up your first door', buttonClass('primary', 'lg'))}
              <a href="#latches" className={buttonClass('secondary', 'lg')}>See the five latches</a>
            </div>
          </div>
          <Knocker />
        </section>

        <Section id="latches" title="Five latches on every door" lead="A request has to pass all of them before it reaches your backend. You set each one per door, and nothing changes in your code.">
          <Latches />
        </Section>

        <Section id="try" title="One header and you’re in" lead="Point your callers at the gateway and give them a key. The rest of the request stays as it is.">
          <CodeBlock className="mt-10" variants={[{ label: 'curl', code: curl }, { label: 'JavaScript', code: js }]} />
        </Section>

        {site?.preview && <Section id="lookout" title="See who came" lead="The dashboard shows who got in, who was turned away and why, as it happens.">{site.preview}</Section>}

        <Section id="limits" title="What it won’t do">
          <ul className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              ['Run as a cluster', 'It is one process. Rate limits live in Redis, but blocks, crowds and fuses are kept in memory.'],
              ['Stop a flood', 'It turns away abusive HTTP callers early. An attack that fills your network needs help further upstream.'],
              ['Hold a call for long', 'A door waits 30 seconds for the backend at most, so it is no place for endless streams or hour-long uploads.'],
            ].map(([t, d]) => <li key={t} className="rounded-lg bg-surface p-7"><h3 className="text-xl font-semibold">{t}</h3><p className="mt-2 text-muted">{d}</p></li>)}
          </ul>
        </Section>

        <section aria-labelledby="cta-h" className="on-ink mt-20 flex flex-col items-center gap-x-12 gap-y-8 rounded-lg bg-ink px-6 py-12 text-center text-on-ink sm:mt-28 sm:px-14 md:flex-row md:text-left">
          <Bird crest={1} className="h-48 shrink-0" />
          <div>
            <h2 id="cta-h" className="font-display text-4xl sm:text-5xl">Knock, knock</h2>
            <p className="mt-4 max-w-md text-lg text-on-ink-muted">Make a workspace, put up a door in front of your API and send a first request. It takes a few minutes.</p>
            {start('Get started', buttonClass('sun', 'lg', 'mt-7'))}
          </div>
        </section>
      </main>

      <footer className="flex flex-wrap items-center gap-x-2 gap-y-3 py-10">
        <span className="mr-auto text-muted">Tooki {__APP_VERSION__}</span>
        <a href={docs} className={buttonClass('ghost', 'sm')}>API reference</a>
        {github && <a href={github} rel="noopener noreferrer" className={buttonClass('ghost', 'sm')}>GitHub</a>}
        {!site && <Link to="/login" className={buttonClass('ghost', 'sm')}>Log in</Link>}
      </footer>
    </div>
  )
}
