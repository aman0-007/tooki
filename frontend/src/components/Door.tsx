import { Link } from 'react-router-dom'
import type { Route } from '../api/client'
import { doorState } from '../lib/door'
import { Bird } from './Bird'
import { DoorBadge } from './RouteForm'
import { CopyButton, cx } from './ui'

/** One route, drawn as the door it is. The colour is decoration and follows its place in the list. The bird on the lintel raises its crest when the breaker trips. */
export function Door({ route: r, index, url, menu }: { route: Route; index: number; url: string; menu: React.ReactNode }) {
  const s = doorState(r)
  const shut = !r.is_active
  return (
    <article className={cx('door relative flex h-full flex-col px-5 pt-9 pb-5', shut ? 'bg-border-strong/35 !text-fg' : `tint-${index % 4}`)}>
      <Bird crest={s.word === 'Tripped' ? 1 : s.word === 'Testing' ? 0.6 : 0.12} mood={shut ? 'asleep' : s.word === 'Tripped' ? 'alert' : 'calm'} className="mx-auto h-24" />
      <div className="mt-4 flex flex-1 flex-col rounded-[20px] bg-surface p-4 text-fg">
        <div className="flex items-center justify-between gap-2">
          <span title={s.hint}><DoorBadge route={r} /></span>
          <div className="-my-1 -mr-1.5 flex">
            <CopyButton text={url} iconOnly variant="ghost" label={`Copy the address of ${r.path_prefix}`} />
            {menu}
          </div>
        </div>
        <h2 className="mt-2 min-w-0">
          <Link to={`/app/routes/${r.id}/overview`} className="block truncate font-mono text-lg font-semibold hover:underline" title={r.path_prefix}>{r.path_prefix}</Link>
        </h2>
        <p className="truncate font-mono text-[13px] text-muted" title={r.target_url}>{r.target_url.replace(/^https?:\/\//, '')}</p>
        <p className="num mt-auto pt-3 text-sm text-muted">{r.rate_limit_rpm.toLocaleString()} a minute, {r.cache_ttl_sec ? `cached ${r.cache_ttl_sec} s` : 'no cache'}</p>
      </div>
    </article>
  )
}
