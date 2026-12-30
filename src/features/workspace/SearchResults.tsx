import type { Ticket, WorkLog } from '../../shared/domain.mts'
import { createView } from '../../shared/view'
export type Match =
  { ticket: Ticket; source: string; stage: string } | { log: WorkLog; hours: string }
const view = createView<{ matches: Match[]; shown: number }>()
export const showMatches = view.publish
export function SearchResults() {
  const data = view.useSnapshot()
  return (
    <div id="globalResults">
      {data?.matches.slice(0, data.shown).map((m, i) => {
        if ('ticket' in m) {
          const t = m.ticket
          return (
            <button key={'t' + t.id} type="button" className="workRow" data-result={i}>
              <span>
                <b>#{t.no}</b> {t.title}
              </span>
              <small>
                {m.source} · {m.stage} · {t.pic}
              </small>
            </button>
          )
        }
        const l = m.log
        return (
          <details key={'l' + l.id} className="workLog">
            <summary>
              {l.desc}{' '}
              <small>
                Work log · {l.date} · {l.by} · {m.hours}
              </small>
            </summary>
            <div>
              {[
                l.ticket && '#' + l.ticket,
                l.type,
                l.status,
                l.reqBy,
                l.delayed && 'Delayed #' + l.delayed,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div>{l.notes}</div>
          </details>
        )
      })}
      {data && data.matches.length > data.shown && (
        <button id="globalMore" type="button" className="btn">
          Show more results
        </button>
      )}
    </div>
  )
}
