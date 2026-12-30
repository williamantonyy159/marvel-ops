import { OperationsHome } from './OperationsHome'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
export type BriefingProps = React.ComponentProps<typeof Briefing>
export function mountReport(container: HTMLElement) {
  const root = createRoot(container)
  return {
    home(props: React.ComponentProps<typeof OperationsHome>) {
      flushSync(() => root.render(<OperationsHome {...props} />))
    },
    briefing(props: BriefingProps) {
      flushSync(() => root.render(<Briefing {...props} />))
    },
    monthly(data: Monthly, highlights: [string, Cell][]) {
      flushSync(() => root.render(<ManagementReport data={data} highlights={highlights} />))
    },
    unmount() {
      root.unmount()
    },
  }
}
export type Cell = string | number | null
export type Sheet = [string, string[], Cell[][], boolean?]
export type Monthly = {
  month: string
  heading: string
  summary: string
  sheets: Sheet[]
  notes: string[]
}

function heatLevel(value: Cell) {
  if (typeof value !== 'number') return ''
  return value > 100
    ? 'over'
    : value >= 85
      ? 'near'
      : value >= 50
        ? 'within'
        : value
          ? 'light'
          : 'empty'
}
export function ReportTable({ sheet: [title, headers, rows, heat] }: { sheet: Sheet }) {
  if (!rows.length) return <p>No {title.toLowerCase()} records in this period.</p>
  return (
    <div className="mgScroll" tabIndex={0} role="region" aria-label={title}>
      <table className="mgTable">
        <caption>{title}</caption>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((value, i) => {
                const level = heat && i > 0 ? heatLevel(value) : ''
                return (
                  <td key={i} className={level}>
                    {value ?? '—'}
                    {level ? '%' : ''}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function ManagementReport({
  data,
  highlights,
}: {
  data: Monthly
  highlights: [string, Cell][]
}) {
  return (
    <>
      <div className="opsLine">
        <button type="button" className="btn" id="mgPrint">
          Print / Save PDF
        </button>
        <button type="button" className="btn" id="mgExcel">
          Download Excel
        </button>
      </div>
      <article id="mgReport">
        <h2>{data.heading}</h2>
        <dl className="mgHighlights">
          {highlights.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {data.sheets.map((sheet) => (
          <ReportTable key={sheet[0]} sheet={sheet} />
        ))}
        {data.notes.map((n) => (
          <p key={n} className="muted">
            {n}
          </p>
        ))}
      </article>
    </>
  )
}
export function Briefing({
  report,
  load,
  blocks,
  limit,
  apply,
}: {
  report: string
  load?: Sheet
  blocks?: { ticket: string; owner: string; action: string }[]
  limit?: number
  apply?: (n: number) => void
}) {
  return (
    <>
      {limit !== undefined && (
        <>
          <label>
            Stage SLA in working days{' '}
            <input
              className="in"
              type="number"
              min="1"
              max="365"
              id="slaLimit"
              defaultValue={limit}
            />
          </label>{' '}
          <button
            type="button"
            className="btn"
            id="slaChange"
            onClick={() => {
              const input = document.querySelector<HTMLInputElement>('#slaLimit')
              if (input) apply?.(input.valueAsNumber)
            }}
          >
            Apply
          </button>
        </>
      )}
      <button type="button" className="btn" id="opsBack">
        Back
      </button>{' '}
      <button type="button" className="btn" id="copyOps">
        Copy report
      </button>
      {load && <ReportTable sheet={load} />}
      {blocks && (
        <>
          <h3>Blocker follow-up</h3>
          {blocks.length ? (
            <ul>
              {blocks.map((r, i) => (
                <li key={i}>
                  <button type="button" className="lk" data-op="goto" data-key={r.ticket}>
                    #{r.ticket}
                  </button>{' '}
                  · <b>{r.owner}</b> · {r.action}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No unresolved blockers.</p>
          )}
          <p className="muted">Follow up with the listed owner. No messages are sent.</p>
        </>
      )}
      <pre>{report}</pre>
    </>
  )
}
