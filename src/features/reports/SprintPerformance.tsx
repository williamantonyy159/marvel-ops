import { createRef, useState, useImperativeHandle } from 'react'
import { flushSync } from 'react-dom'
import type { View } from './performance'
type Options = View['options']
import { analyze, series, type Delivery, type Checkpoint } from './history.mts'
import { groups } from './metrics.mts'

const handle = createRef<(view: View | null) => void>()
export function publish(view: View | null) {
  const update = handle.current
  if (!update) throw Error('Sprint performance is not mounted')
  flushSync(() => update(view))
}
export function SprintPerformance() {
  const [view, set] = useState<View | null>(null)
  useImperativeHandle(handle, () => set, [])
  const snapshot = view?.snapshot,
    ready = snapshot?.time,
    monthly = !!view?.monthly
  const period = view?.options.period()
  const status = !view
    ? ''
    : ready && period
      ? period.rFrom +
        ' – ' +
        period.rTo +
        ' · History loaded at ' +
        ready +
        '. Refresh after ticket changes.'
      : snapshot?.error
        ? 'Could not load ticket history. Try again.'
        : snapshot?.loading
          ? 'Reading activity history…'
          : 'Delivery trends, cycle time and delays.'
  return (
    <section id="sprintReport" className="panel" hidden={!view}>
      <div className="bar">
        <h2>Sprint performance</h2>
        <span className="sp" />
        <div className="seg" id="trendPeriod" hidden={!ready}>
          <button
            type="button"
            id="trendWeek"
            aria-pressed={!monthly}
            onClick={() => view?.trend(false)}
          >
            Weekly
          </button>
          <button
            type="button"
            id="trendMonth"
            aria-pressed={monthly}
            onClick={() => view?.trend(true)}
          >
            Monthly
          </button>
        </div>
        <button
          className="btn"
          id="loadSprint"
          type="button"
          disabled={!!snapshot?.loading}
          onClick={view?.load}
        >
          {ready ? 'Refresh history' : snapshot?.error ? 'Retry' : 'Load report'}
        </button>
      </div>
      <p className="lead" id="sprintStatus" role="status">
        {status}
      </p>
      <div id="sprintData">
        {view && ready && snapshot.checkpoint ? (
          <PerformanceData
            options={view.options}
            checkpoint={snapshot.checkpoint}
            monthly={monthly}
          />
        ) : null}
      </div>
    </section>
  )
}
function average(rows: Delivery[]) {
  const cycles = rows.map((r) => r.cycle).filter((c) => c !== null)
  return cycles.length ? (cycles.reduce((a, b) => a + b, 0) / cycles.length).toFixed(1) + 'd' : '—'
}
function PerformanceData({
  options,
  checkpoint,
  monthly,
}: {
  options: Options
  checkpoint: Checkpoint
  monthly: boolean
}) {
  const { rFrom, rTo, leaveState } = options.period(),
    { H, RM, plural, elapsed } = options
  const { deliveries, stages } = analyze(
    [...checkpoint.moves.values()],
    checkpoint.byId,
    rFrom,
    rTo,
    elapsed,
  )
  const trend = series(deliveries, rFrom, rTo, monthly),
    peak = trend.reduce((n, b) => Math.max(n, b.count), 1)
  const people = groups(deliveries, (row) => row.person).sort((a, b) => b[1].length - a[1].length)
  const measured = deliveries.filter((d) => d.cycle !== null).length
  const { cap, min } = options.periodFacts(),
    remaining = cap - min
  const metric = (label: string, value: string | number, detail: string) => (
    <div>
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  )
  const slow = stages.filter((s) => s.slow.size >= 2)
  return (
    <>
      <div className="sprintMetrics">
        {metric('Delivered', deliveries.length, 'First recorded completion')}
        {metric(
          'Average cycle',
          average(deliveries),
          measured + ' of ' + deliveries.length + ' measured',
        )}
        {metric('Recurring delays', slow.length, 'Stages with 2+ slow tickets')}
        {metric(
          remaining < 0 ? 'Over capacity' : 'Left for sprint',
          leaveState === 'ready' ? H(Math.abs(remaining)) : '—',
          H(min) + ' unplanned',
        )}
      </div>
      <div className="pg">
        <section>
          <h3>Delivery trend</h3>
          <p className="unote">
            {monthly ? 'Calendar month' : 'Week starting Monday'} · Selected dates only
          </p>
          <div className="trendRows">
            {trend.reverse().map((b) => (
              <div key={b.key}>
                <span>{b.key}</span>
                <span className="bars trk">
                  <i style={{ width: (100 * b.count) / peak + '%', background: 'var(--good)' }} />
                </span>
                <b>{b.count}</b>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3>By developer</h3>
          <p className="unote">Assigned at completion</p>
          {people.length ? (
            <table className="tb">
              <thead>
                <tr>
                  <th>Developer</th>
                  <th className="n">Delivered</th>
                  <th className="n">Avg cycle</th>
                </tr>
              </thead>
              <tbody>
                {people.map(([name, rows]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td className="n">{rows.length}</td>
                    <td className="n">{average(rows)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            'No recorded completions in this period.'
          )}
        </section>
      </div>
      {deliveries.length ? (
        <details className="unote" style={{ marginBottom: 24 }}>
          <summary>View {plural(deliveries.length, 'delivered ticket')}</summary>
          <div style={{ overflow: 'auto' }}>
            <table className="tb">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Developer</th>
                  <th>Delivered</th>
                  <th className="n">Cycle</th>
                </tr>
              </thead>
              <tbody>
                {deliveries
                  .slice()
                  .reverse()
                  .map((d) => {
                    const t = checkpoint.byId.get(d.id),
                      no = t?.no || d.id
                    return (
                      <tr key={d.id}>
                        <td>
                          <a
                            href={RM + encodeURIComponent(no)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            #{no}
                          </a>{' '}
                          {t?.title}
                        </td>
                        <td>{d.person}</td>
                        <td>{d.date}</td>
                        <td className="n">{d.cycle === null ? 'Unknown start' : d.cycle + 'd'}</td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
      <h3>Time in stage</h3>
      <p className="unote">
        Visits ending in this period. A slow ticket spent at least 3 working days in one visit.
      </p>
      {stages.length ? (
        <table className="tb">
          <thead>
            <tr>
              <th>Stage</th>
              <th className="n">Visits</th>
              <th className="n">Average</th>
              <th className="n">Slow tickets</th>
            </tr>
          </thead>
          <tbody>
            {stages.map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td>
                <td className="n">{s.count}</td>
                <td className="n">{(s.total / s.count).toFixed(1)}d</td>
                <td
                  className="n"
                  style={
                    s.slow.size >= 2 ? { color: 'var(--warn-ink)', fontWeight: 600 } : undefined
                  }
                >
                  {s.slow.size}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        'No recorded stage exits with known start dates.'
      )}
      <details className="unote">
        <summary>How these figures are calculated</summary>
        Each ticket counts once when it first moves to Complete or Closed. Deleted tickets and
        tickets created already complete are excluded. Cycle time starts at the first known On
        Development entry. Missing starts are excluded from averages. Durations count weekdays
        before the exit date, excluding public holidays. Same-day changes take zero days. History
        before Activity was enabled may be missing. Remaining sprint capacity is available team time
        minus counted unplanned hours. Actual sprint effort is not logged.
      </details>
    </>
  )
}
