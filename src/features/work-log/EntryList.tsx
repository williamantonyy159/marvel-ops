import { createRef, useState, useImperativeHandle } from 'react'
import { flushSync } from 'react-dom'
import { groupEntries, type Entry, type Filters } from './entries.mts'
interface View {
  entries: Entry[]
  open: (entry: Entry, duplicate: boolean) => void
  clear: (all: boolean) => void
  page: (more: boolean) => void
  shown: number
  filters: Filters
  editable: boolean
  today: string
  editing: string | undefined
  hours: (minutes: number) => string
  dateLabel: (date: string) => string
  color: (type: string) => string
  link: string
}
const handle = createRef<(view: View | null) => void>()
export function renderEntries(view: View | null) {
  const update = handle.current
  if (!update) throw Error('Work log is not mounted')
  flushSync(() => update(view))
}
function EntryRow({ entry: l, view }: { entry: Entry; view: View }) {
  const excluded = view.filters.excluded(l)
  return (
    <tr
      className={'e' + (excluded ? ' nc' : '') + (l.id === view.editing ? ' now' : '')}
      data-id={l.id}
      onClick={(event) => {
        if (!view.editable || !(event.target instanceof Element) || event.target.closest('a'))
          return
        view.open(l, !!event.target.closest('.copyLog'))
      }}
    >
      <td className="rq">
        {view.editable ? (
          <>
            <button type="button" className="d" aria-label={'Edit ' + l.desc}>
              {l.desc}
            </button>{' '}
            <button type="button" className="lk copyLog" aria-label={'Duplicate ' + l.desc}>
              Duplicate
            </button>
          </>
        ) : (
          <strong>{l.desc}</strong>
        )}
        <div className="m">
          <span>
            <i className="dot" style={{ background: view.color(l.type), marginRight: 6 }} />
            {l.type}
          </span>
          {l.ticket && (
            <a href={view.link + encodeURIComponent(l.ticket)} target="_blank" rel="noopener">
              #{l.ticket}
            </a>
          )}
          {l.urgent && <span className="tag red">Urgent</span>}
          {l.status && l.status !== 'Done' && <span className="tag">{l.status}</span>}
          {l.delayed && <span>delayed #{l.delayed}</span>}
          {excluded && <span className="tag or">Not counted: over 8h</span>}
        </div>
      </td>
      <td className="by">{l.originalLabel ?? l.by}</td>
      <td className="fr">{l.reqBy}</td>
      <td className="tm">{l.reqTime}</td>
      <td className="h">{view.hours(l.minutes)}</td>
    </tr>
  )
}
export function EntryList() {
  const [view, setView] = useState<View | null>(null)
  useImperativeHandle(handle, () => setView, [])
  const f = view?.filters
  const filtered = !!(f && (f.query.trim() || f.by || f.type || f.status || f.drill))
  const count = view?.entries.length ?? 0
  const result = view && groupEntries(view.entries, view.shown, view.filters.excluded)
  return (
    <>
      <div id="drillBox">
        {f?.drill && (
          <>
            <button
              type="button"
              className="drill"
              id="dropDrill"
              onClick={() => view?.clear(false)}
              aria-label={'Remove filter ' + f.drill.label}
              style={{ marginBottom: 10 }}
            >
              <span>From Pulse: {f.drill.label}</span>
              <b aria-hidden="true">×</b>
            </button>{' '}
            <a className="lk" href="#pulse">
              Back to Pulse
            </a>
          </>
        )}
      </div>
      <div className="lsum">
        <span id="logSum" role="status">
          {view &&
            result &&
            (filtered || result.omitted > 0) &&
            `${count} ${count === 1 ? 'entry' : 'entries'} · ${view.hours(result.total)}${result.omitted ? ' · ' + result.omitted + ' excluded' : ''}`}
        </span>
        <button
          className="btn ghost"
          type="button"
          id="clearF"
          onClick={() => view?.clear(true)}
          hidden={!filtered}
        >
          Clear filters
        </button>
      </div>
      <div id="logList">
        {view &&
          result &&
          (count ? (
            <table className="log">
              <thead>
                <tr>
                  <th>Request</th>
                  <th className="by">Handled by</th>
                  <th className="fr">Requested by</th>
                  <th className="tm">Time</th>
                  <th className="h">Hours</th>
                </tr>
              </thead>
              {[...result.groups].map(([day, group]) => (
                <tbody key={day}>
                  <tr className="dayr">
                    <th colSpan={5} scope="rowgroup">
                      {day === view.today ? 'Today' : view.dateLabel(day)}
                      <span>{view.hours(group.minutes)}</span>
                    </th>
                  </tr>
                  {group.rows.map((entry) => (
                    <EntryRow key={entry.id} entry={entry} view={view} />
                  ))}
                </tbody>
              ))}
            </table>
          ) : (
            <div className="empty">
              {filtered
                ? 'No entries match these filters in this period.'
                : 'Nothing logged in this period.'}
            </div>
          ))}
      </div>
      <div id="logMore" className="more">
        {view &&
          (count > view.shown ? (
            <>
              <span>
                Showing {view.shown} of {count}
              </span>
              <button className="btn" type="button" id="moreBtn" onClick={() => view?.page(true)}>
                Show 25 more
              </button>
            </>
          ) : count > 25 ? (
            <>
              <span>All {count} entries shown</span>
              <button
                className="btn ghost"
                type="button"
                id="lessBtn"
                onClick={() => view?.page(false)}
              >
                Show fewer
              </button>
            </>
          ) : null)}
      </div>
    </>
  )
}
