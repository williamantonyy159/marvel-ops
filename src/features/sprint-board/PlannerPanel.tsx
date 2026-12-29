import { useState, useImperativeHandle, type Ref } from 'react'
import type { PlannerView } from './planner'
import { Burndown, Progress, Summary } from './PlannerReports'
export type PlannerHandle = (view: PlannerView | null) => void
export function Planner({ ref }: { ref: Ref<PlannerHandle> }) {
  const [view, setView] = useState<PlannerView | null>(null)
  useImperativeHandle(ref, () => setView, [])
  const rows = view?.rows ?? []
  const edit = view?.edit
  return (
    <details id="planner" hidden>
      <summary>Sprint planner</summary>
      <div className="planTop">
        <select className="in" id="planSelect" aria-label="Choose sprint"></select>
        <button type="button" className="btn" id="planReload">
          Refresh
        </button>
        <button type="button" className="btn" id="planNew" hidden>
          New sprint
        </button>
      </div>
      <p id="planStatus" role="status"></p>
      <form id="forecastScenario" hidden></form>
      <form id="planForm" hidden>
        <fieldset id="planFields">
          <legend>Sprint commitment</legend>
          <div className="planDates">
            <label>
              Name
              <input className="in" id="planName" maxLength={100} required />
            </label>
            <label>
              Start
              <input
                className="in"
                type="date"
                id="planStart"
                min="1000-01-01"
                max="9999-12-31"
                required
              />
            </label>
            <label>
              End
              <input
                className="in"
                type="date"
                id="planEnd"
                min="1000-01-01"
                max="9999-12-31"
                required
              />
            </label>
          </div>
          <label>
            Goal
            <input
              className="in"
              id="planGoal"
              maxLength={500}
              placeholder="What should this sprint deliver?"
            />
          </label>
          <div className="planTop" id="planAddBar" hidden>
            <select className="in" id="planPick" aria-label="Active ticket to commit"></select>
            <button type="button" className="btn" id="planAdd">
              Add ticket
            </button>
          </div>
          <p id="scopeEmpty" hidden={!!rows.length}>
            No tickets committed.
          </p>
          <div className="planScroll">
            <table className="tb" aria-label="Sprint hours by ticket">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Estimate (h)</th>
                  <th>Actual (h)</th>
                  <th className="n">Difference (h)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody id="planRows">
                {rows.map((row, i) => (
                  <tr key={row.ticket} data-row={i}>
                    <td>
                      <b>#{row.ticket}</b> {row.info?.title || 'Ticket unavailable'}
                      <small>{[row.info?.pic, row.info?.status].filter(Boolean).join(' · ')}</small>
                    </td>
                    {(['estimate', 'actual'] as const).map((field) => (
                      <td key={field}>
                        <input
                          type="number"
                          className="in"
                          step="0.01"
                          min={field === 'estimate' ? '0.01' : '0'}
                          max="8760"
                          data-hours={field}
                          aria-label={`${field === 'estimate' ? 'Estimated' : 'Actual'} hours for #${row.ticket}`}
                          required={field === 'estimate'}
                          defaultValue={
                            row[field] == null ? '' : Math.round((row[field] / 60) * 100) / 100
                          }
                        />
                      </td>
                    ))}
                    <td className="n" data-variance="">
                      {!view || row.actual == null || !row.estimate
                        ? '—'
                        : (row.actual > row.estimate ? '+' : '') +
                          view.H(row.actual - row.estimate)}
                    </td>
                    <td>
                      {edit && (
                        <button
                          type="button"
                          className="lk"
                          data-remove={i}
                          aria-label={`Remove #${row.ticket}`}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Enter cumulative planned-work hours. Leave actuals blank until reported. Hours are
            stored to the nearest minute.
          </p>
        </fieldset>
        <p className="muted">
          The first save preserves the commitment for Sprint review. Older plans keep the scope from
          before their next edit.
        </p>
        <button className="btn pri" id="planSave" type="submit">
          Save sprint
        </button>
        <div id="planSummary" className="sprintMetrics">
          {view && <Summary {...view} />}
        </div>
        <div id="planProgress">{view && <Progress {...view} />}</div>
        <div className="planReports">
          <section>
            <h3>Burndown</h3>
            <p className="muted">Reconstructed from current scope and stage dates.</p>
            <div id="planChart">{view && <Burndown {...view} />}</div>
          </section>
          <section id="planForecast" hidden>
            <h3>Capacity forecast</h3>
            <label>
              Unplanned reserve for this sprint (hours)
              <input
                className="in"
                id="planReserve"
                form="forecastScenario"
                type="number"
                min="0"
                step="0.01"
                placeholder="Use recent average"
              />
            </label>
            <small>Preview only. Clear to return to the recent average.</small>
            <div id="planCapacity" role="status"></div>
          </section>
        </div>
      </form>
    </details>
  )
}
