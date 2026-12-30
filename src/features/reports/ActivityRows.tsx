import { Fragment } from 'react'
import { createView } from '../../shared/view'
import type { ActivityRow } from './activity'
const view = createView<{ rows: ActivityRow[]; busy: boolean; restoring: string }>()
export const showActivityRows = view.publish
const fieldNames: Record<string, string> = {
  no: 'Ticket number',
  pic: 'Assigned to',
  by: 'Handled by',
  desc: 'Description',
  reqBy: 'Requested by',
  reqTime: 'Request time',
  longOk: 'Hours confirmed',
  appFix: 'App fix',
  sp: 'Story points',
  kendala: 'Blocker',
  update: 'Update note',
  statusSince: 'Stage since',
  updatedOn: 'Last check-in',
  createdOn: 'Created on',
}

function label(key: string) {
  return Object.hasOwn(fieldNames, key) ? fieldNames[key] : key
}
function visible(key: string) {
  return !['ts', 'updatedAt', 'revision'].includes(key)
}
function value(v: unknown) {
  if (v === undefined) return <i className="muted">Absent</i>
  if (v === null || v === '') return <i className="muted">Empty</i>
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}
export function ActivityRows() {
  const state = view.useSnapshot()
  return (
    <div id="activityRows">
      {state?.rows.map(
        ({ id, before, after, kind, title, action, email, time, recordId, latest }) => {
          const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
            (k) =>
              visible(k) &&
              k !== 'memberId' &&
              JSON.stringify(before[k]) !== JSON.stringify(after[k]),
          )
          return (
            <details key={id} data-event={id}>
              <summary>
                <strong className={action.toLowerCase()}>{action}</strong> {title}{' '}
                <span>
                  {email} · {time} WIB
                </span>
              </summary>
              <div className="fields">
                {keys.length ? (
                  <>
                    <div className="field muted">
                      <b>Field</b>
                      <b>Before</b>
                      <b>After</b>
                    </div>
                    {keys.map((k) => (
                      <div key={k} className="field">
                        <b>{label(k)}</b>
                        <span>{value(before[k])}</span>
                        <span>{value(after[k])}</span>
                      </div>
                    ))}
                  </>
                ) : (
                  <p>Saved without changing any visible fields.</p>
                )}
                <div className="bar">
                  <span className="muted">Record ID · {recordId}</span>
                  {action === 'Deleted' &&
                    (latest ? (
                      <details className="restorePreview">
                        <summary>Preview restoration</summary>
                        <p>
                          Restores the original ID and values below. If the record changed, the
                          restore will stop.
                        </p>
                        <dl>
                          {Object.entries(before)
                            .filter(([k]) => visible(k))
                            .map(([k, v]) => (
                              <Fragment key={k}>
                                <dt>{label(k)}</dt>
                                <dd>{value(v)}</dd>
                              </Fragment>
                            ))}
                        </dl>
                        <button
                          type="button"
                          className="btn pri"
                          data-restore={id}
                          disabled={state.busy}
                        >
                          {state.restoring === id
                            ? 'Restoring…'
                            : kind === 'tickets'
                              ? 'Restore ticket'
                              : 'Restore work log'}
                        </button>
                      </details>
                    ) : (
                      <span className="muted">A newer version exists in Activity.</span>
                    ))}
                </div>
              </div>
            </details>
          )
        },
      )}
    </div>
  )
}
