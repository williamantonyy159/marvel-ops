import type { PlannerView } from './planner'

function Stat({ title, value, detail }: { title: string; value: string | number; detail: string }) {
  return (
    <div>
      <span className="muted">{title}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  )
}
export function Summary({ summary: m, H, rows }: PlannerView) {
  return (
    <>
      <Stat title="Committed" value={H(m.estimate)} detail={rows.length + ' tickets'} />
      <Stat
        title="Actual"
        value={m.reported ? H(m.actual) : '—'}
        detail={m.reported + ' of ' + rows.length + ' reported'}
      />
      <Stat
        title="Actual − estimate"
        value={m.reported ? (m.difference > 0 ? '+' : '') + H(m.difference) : '—'}
        detail="Reported tickets only"
      />
      <Stat title="Working days" value={m.count} detail="Excludes holidays" />
    </>
  )
}

export function Progress({ rows, summary, H }: PlannerView) {
  if (!rows.length) return null
  const groups = new Map<string, number>()
  let finished = 0
  for (const row of rows) {
    const name = row.info?.pic || 'Unassigned'
    groups.set(name, (groups.get(name) || 0) + (row.estimate || 0))
    if (['Complete', 'Closed'].includes(row.info?.status ?? '')) finished++
  }
  return (
    <>
      <h3>
        Delivery · {finished} of {rows.length} complete or closed
      </h3>
      <progress aria-label="Tickets delivered" max={rows.length} value={finished} />
      <h3>Estimated hours by owner</h3>
      {[...groups]
        .sort((a, b) => b[1] - a[1])
        .map(([owner, total]) => (
          <div className="planOwner" key={owner}>
            <span>{owner}</span>
            <progress
              aria-label={owner + ' share of estimates'}
              max={summary.estimate || 1}
              value={total}
            />
            <b>{H(total)}</b>
          </div>
        ))}
    </>
  )
}

export function Burndown({ summary: m, today, H }: PlannerView) {
  if (!m.series[0]) return <>Select a valid sprint of up to 366 days.</>
  if (!m.estimate) return <>Add estimates to see the burndown.</>
  const hours = (minutes: number | null) => (minutes == null ? '—' : H(minutes))
  const points = [
    {
      day: 'Start',
      remaining: m.series[0].day <= today ? m.estimate : null,
      ideal: m.count ? m.estimate : null,
    },
    ...m.series,
  ]
  const x = (i: number) => 64 + (564 * i) / (points.length - 1),
    y = (v: number) => 18 + 159 * (1 - v / m.estimate)
  const plot = (key: 'ideal' | 'remaining') =>
    points.map((p, i) => (p[key] == null ? '' : x(i) + ',' + y(p[key]))).join(' ')
  const remaining = points.filter((p) => p.remaining != null)
  const last = remaining.at(-1)
  return (
    <>
      <div className="planKey">
        <b>Remaining estimate</b> · Dashed line shows ideal pace
      </div>
      <svg
        viewBox="0 0 650 208"
        role="img"
        aria-label="Burndown of estimated hours remaining. Daily values follow."
      >
        {[1, 0.5, 0].map((f) => (
          <g key={f}>
            <path d={`M64 ${y(f * m.estimate)} H628`} stroke="var(--line)" />
            <text x="58" y={y(f * m.estimate) + 4} textAnchor="end">
              {hours(f * m.estimate)}
            </text>
          </g>
        ))}
        <polyline
          fill="none"
          stroke="var(--mute)"
          strokeDasharray="6 5"
          strokeWidth="2"
          points={plot('ideal')}
        />
        <polyline fill="none" stroke="var(--h3)" strokeWidth="3" points={plot('remaining')} />
        {last && (
          <circle cx={x(remaining.length - 1)} cy={y(last.remaining ?? 0)} r="4" fill="var(--h3)" />
        )}
        <text x="64" y="201">
          {m.series[0].day}
        </text>
        <text x="628" y="201" textAnchor="end">
          {m.series.at(-1)?.day}
        </text>
      </svg>
      <p className="muted">
        {last
          ? hours(last.remaining) + ' remaining on ' + last.day + '.'
          : 'Sprint has not started.'}{' '}
        Current scope, reconstructed using the current Complete or Closed stage date. Reopened and
        undated tickets stay open.
        {m.unknown ? ' ' + m.unknown + ' completion dates unavailable.' : ''}
      </p>
      <details>
        <summary>Daily values</summary>
        <div className="planDaily">
          <table className="tb">
            <thead>
              <tr>
                <th>Date</th>
                <th>Ideal</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.day}>
                  <td>{p.day}</td>
                  <td>{hours(p.ideal)}</td>
                  <td>{hours(p.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
