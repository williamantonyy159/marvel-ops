import { createRef, useImperativeHandle, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import type { WorkLog, Ticket } from '../../shared/domain.mts'
import { workTypes as TYPES } from '../../shared/workTypes.mts'
import { commonest, fixJobs, groupBy, jobKey, reqKey, sum } from './requests.mts'
import type { Period } from './period'
import { hoursChart } from './HoursChart'
const handle = createRef<(content: ReactNode) => void>()
export function renderGrid(content: ReactNode) {
  const update = handle.current
  if (!update) throw Error('Pulse is not mounted')
  flushSync(() => update(content))
}
export function PulseGrid() {
  const [content, set] = useState<ReactNode>(null)
  useImperativeHandle(handle, () => set, [])
  return (
    <div
      className="pg"
      id="pgrid"
      onKeyDown={(e) => {
        if (
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          !(e.target instanceof HTMLButtonElement) ||
          !e.target.matches('.cc button.c') ||
          !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)
        )
          return
        const c = [
            ...e.currentTarget.querySelectorAll<HTMLButtonElement>('.cc button.c:not(:disabled)'),
          ],
          i = c.indexOf(e.target),
          n =
            c[
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? c.length - 1
                  : Math.max(0, Math.min(c.length - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)))
            ]
        if (!n) return
        e.preventDefault()
        e.target.tabIndex = -1
        n.tabIndex = 0
        n.focus()
      }}
    >
      {content}
    </div>
  )
}
function heat(v: number, max: number) {
  const lv = Math.min(4, Math.max(1, Math.ceil((v / max) * 4)))
  return { background: 'var(--h' + lv + ')', color: 'var(--hi' + lv + ')' }
}
function Ramp({ unit }: { unit: string }) {
  return (
    <div className="ramp">
      Fewer {unit} <i className="z" />
      {[1, 2, 3, 4].map((i) => (
        <i key={i} style={{ background: 'var(--h' + i + ')' }} />
      ))}{' '}
      More
    </div>
  )
}
const compact: Record<string, string> = {
  Patching: 'Patch',
  'Prod case': 'Prod',
  Regulatory: 'Reg.',
}
function peopleHeat(
  L: WorkLog[],
  { capacity, rFrom, rTo, typeParts, reportLabel, H, pct, dr, plural }: Period,
) {
  const available = new Map(capacity(rFrom, rTo).people.map((p) => [p.name, p.available]))
  const names = [...new Set([...available.keys(), ...L.map((l) => l.by).filter(Boolean)])]
  const rows = names
      .map((p) => {
        const E = L.filter((l) => l.by === p)
        return { p, E, m: sum(E), parts: typeParts(E) }
      })
      .sort((a, b) => b.m - a.m),
    mx = Math.max(1, ...rows.flatMap((r) => r.parts.map((x) => x.m))),
    tot = sum(L)
  const first = rows[0]
  if (!first) return <p>No members in this period.</p>
  return (
    <>
      <p className="lead">
        <b>{reportLabel(first.p)}</b> handled the most: {H(first.m)}, or {pct(first.m, tot)} of the
        total.
      </p>
      <table className="hp">
        <thead>
          <tr>
            <th />
            {TYPES.map((t) => (
              <th key={t.n} scope="col" title={t.n} aria-label={t.n}>
                <i className="dot" style={{ background: 'var(' + t.v + ')' }} />
                <span className="fullType">{t.s}</span>
                <span className="compactType">{compact[t.s] || t.s}</span>
              </th>
            ))}
            <th className="tot">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const cap = available.get(r.p)
            return (
              <tr key={r.p}>
                <th scope="row">
                  {r.E.length ? (
                    <button
                      type="button"
                      className="lk"
                      data-dr={dr('Handled by ' + r.p, (l) => l.by === r.p)}
                    >
                      {reportLabel(r.p)}
                    </button>
                  ) : (
                    reportLabel(r.p)
                  )}
                </th>
                {r.parts.map(({ t, m }) => {
                  const n = r.E.filter((l) => l.type === t.n).length,
                    nm = r.p + ', ' + t.n.toLowerCase()
                  return m ? (
                    <td key={t.n}>
                      <button
                        type="button"
                        style={heat(m, mx)}
                        data-dr={dr(nm, (l) => l.by === r.p && l.type === t.n)}
                        aria-label={nm + ', ' + H(m)}
                        data-tip={nm + '\n' + plural(n, 'request') + ', ' + H(m)}
                      >
                        {H(m)}
                      </button>
                    </td>
                  ) : (
                    <td key={t.n} className="z" />
                  )
                })}
                <td className="tot">
                  {H(r.m)}
                  {cap ? (
                    <small>
                      {pct(r.m, cap)} of {H(cap)}
                    </small>
                  ) : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <Ramp unit="hours" />
      <p className="unote">Percentages use each person’s available hours.</p>
    </>
  )
}
function requesterTable(L: WorkLog[], { dr, typeTip, typeParts, H, plural }: Period) {
  const G = groupBy(L, reqKey).map((r) => ({
      ...r,
      n: r.k ? commonest(r.E.map((l) => l.reqBy?.trim() ?? '')) : 'No name given',
    })),
    top = G.slice(0, 8),
    rest = G.slice(8),
    max = G[0]?.m || 1
  const ks = new Set(rest.map((r) => r.k)),
    RE = rest.flatMap((r) => r.E)
  return (
    <table className="tb">
      <thead>
        <tr>
          <th style={{ width: '30%' }}>Requester</th>
          <th style={{ width: '42%' }} />
          <th className="n">Hours</th>
          <th className="n">Requests</th>
        </tr>
      </thead>
      <tbody>
        {top.map((r) => (
          <tr key={r.k}>
            <td>
              <button
                type="button"
                className="lk"
                data-dr={dr(
                  r.k ? 'Requested by ' + r.n : 'No requester name',
                  (l) => reqKey(l) === r.k,
                )}
              >
                {r.n}
              </button>
            </td>
            <td data-tip={r.n + '\n' + typeTip(r.E)}>
              <span className="bars">
                {typeParts(r.E)
                  .filter((p) => p.m)
                  .map((p) => (
                    <i
                      key={p.t.n}
                      style={{ width: (p.m / max) * 100 + '%', background: 'var(' + p.t.v + ')' }}
                    />
                  ))}
              </span>
            </td>
            <td className="n">{H(r.m)}</td>
            <td className="n sub">{r.E.length}</td>
          </tr>
        ))}
        {rest.length ? (
          <tr>
            <td>
              <button
                type="button"
                className="lk"
                data-dr={dr(plural(rest.length, 'other requester'), (l) => ks.has(reqKey(l)))}
              >
                {plural(rest.length, 'other')}
              </button>
            </td>
            <td />
            <td className="n">{H(sum(RE))}</td>
            <td className="n sub">{RE.length}</td>
          </tr>
        ) : null}
      </tbody>
    </table>
  )
}
function fixTable(L: WorkLog[], { dr, H, plural }: Period) {
  const J = fixJobs(L),
    yes = L.filter((l) => l.appFix === 'Yes'),
    none = L.filter((l) => !l.appFix)
  return (
    <>
      <p className="lead">
        {yes.length ? (
          <>
            <b>{H(sum(yes))}</b> is marked as work an app fix could remove.
          </>
        ) : (
          'No request is marked as work an app fix could remove.'
        )}
        {none.length ? (
          <>
            {' '}
            {none.length} of {plural(L.length, 'request')}{' '}
            <span style={{ whiteSpace: 'nowrap' }}>
              <button
                type="button"
                className="lk"
                data-dr={dr('App fix not answered', (l) => !l.appFix)}
              >
                have no answer yet
              </button>
              .
            </span>
          </>
        ) : null}
      </p>
      {J.length ? (
        <>
          <table className="tb">
            <thead>
              <tr>
                <th>Job</th>
                <th className="n">Times</th>
                <th className="n">Hours</th>
                <th className="n">App fix?</th>
              </tr>
            </thead>
            <tbody>
              {J.map((r) => (
                <tr key={r.k}>
                  <td>
                    <button
                      type="button"
                      className="lk"
                      data-dr={dr(r.n, (l) => jobKey(l) === r.k)}
                    >
                      {r.n}
                    </button>
                  </td>
                  <td className="n sub">{r.E.length}</td>
                  <td className="n">{H(r.m)}</td>
                  <td className="n sub">{r.fix || 'Not answered'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note unote">
            Jobs logged more than once, or marked Yes, by hours. Jobs marked No are left out.
            Numbers in the description are ignored when matching.
          </p>
        </>
      ) : (
        <div className="nodata">No repeated job to fix in this period.</div>
      )}
    </>
  )
}
function arrivals(L: WorkLog[], { pd, pad, dr, H, plural }: Period) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    full = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  const slot = (l: WorkLog) => {
      const h = parseInt(l.reqTime ?? '', 10)
      return h < 8 ? 0 : h > 17 ? 11 : h - 7
    },
    dow = (l: WorkLog) => (pd(l.date).getDay() + 6) % 7
  const E = L.filter((l) => l.reqTime && l.date)
  if (!E.length) return <div className="nodata">Add request times when logging to see this.</div>
  const slots = ['Before 8', ...Array.from({ length: 10 }, (_, i) => pad(i + 8)), 'After 18'],
    long = (s: number) =>
      s === 0 ? 'before 08:00' : s === 11 ? 'from 18:00' : `${pad(s + 7)}:00–${pad(s + 7)}:59`
  const g: Record<string, WorkLog[]> = {}
  let mx = 3
  E.forEach((l) => {
    const k = dow(l) + '|' + slot(l)
    const group = (g[k] ??= [])
    group.push(l)
    mx = Math.max(mx, group.length)
  })
  const byH = slots.map((_, s) => E.filter((l) => slot(l) === s).length),
    work = byH.slice(1, 11),
    pk = work.indexOf(Math.max(...work)),
    out = E.filter((l) => dow(l) > 4 || [0, 11].includes(slot(l))).length
  const rows = days.map((_, i) => i).filter((i) => i < 5 || E.some((l) => dow(l) === i))

  return (
    <>
      <p className="lead">
        {work[pk] ? (
          <>
            Most came between{' '}
            <b>
              {pad(pk + 8)}:00 and {pad(pk + 9)}:00
            </b>{' '}
            ({work[pk]} of {E.length}).{' '}
          </>
        ) : null}
        {out || 'None'} came outside working hours (08:00–18:00, Monday to Friday).
        {E.length < L.length ? ' ' + (L.length - E.length) + ' had no time.' : ''}
      </p>
      <table className="ar">
        <thead>
          <tr>
            <th />
            {slots.map((s, i) => (
              <th key={s} scope="col">
                {i === 0 ? '<8' : i === 11 ? '18+' : s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d}>
              <th scope="row">{days[d]}</th>
              {slots.map((_, s) => {
                const c = g[d + '|' + s]
                if (!c) return <td key={s} className="z" />
                const nm = full[d] + ' ' + long(s)
                return (
                  <td key={s}>
                    <button
                      type="button"
                      style={heat(c.length, mx)}
                      data-dr={dr(nm, (l) => !!l.reqTime && dow(l) === d && slot(l) === s)}
                      aria-label={nm + ', ' + plural(c.length, 'request')}
                      data-tip={nm + '\n' + plural(c.length, 'request') + ', ' + H(sum(c))}
                    >
                      {c.length}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Ramp unit="requests" />
    </>
  )
}
export function delayedGroups(L: WorkLog[]) {
  return groupBy(
    L.filter((l) => l.delayed),
    (l) => l.delayed ?? '',
  )
}
function delayedTable(
  G: ReturnType<typeof delayedGroups>,
  linked: Ticket[],
  { dr, H, slabel, pname }: Period,
) {
  if (!G.length)
    return (
      <div className="nodata">
        No entry names a delayed ticket. Fill in “Sprint ticket it delayed” when logging.
      </div>
    )
  return (
    <>
      <table className="tb">
        <thead>
          <tr>
            <th>Sprint ticket</th>
            <th className="n">Interruptions</th>
            <th className="n">Hours</th>
          </tr>
        </thead>
        <tbody>
          {G.slice(0, 8).map((r) => {
            const t = linked.find((x) => x.no === r.k || x.id === r.k)
            return (
              <tr key={r.k}>
                <td>
                  <button
                    type="button"
                    className="lk"
                    data-dr={dr('Delayed #' + r.k, (l) => l.delayed === r.k)}
                  >
                    #{r.k}
                    {t ? ' ' + t.title : ''}
                  </button>
                  {t ? (
                    <div className="unote">
                      {slabel(t.status)}, {pname(t.pic)}
                    </div>
                  ) : null}
                </td>
                <td className="n sub">{r.E.length}</td>
                <td className="n">{H(r.m)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {G.length > 8 ? (
        <p className="unote">
          {G.length - 8} more tickets, {H(sum(G.slice(8).flatMap((r) => r.E)))}.
        </p>
      ) : null}
    </>
  )
}
// Register drill targets once per snapshot, outside React's render cycle.
export function showPulse(
  L: WorkLog[],
  ctx: Period,
  groups: ReturnType<typeof delayedGroups>,
  linked: Ticket[],
) {
  renderGrid(
    <>
      {hoursChart(L, ctx)}
      <section className="panel w4">
        <h2>Hours by person</h2>
        {peopleHeat(L, ctx)}
      </section>
      <section className="panel">
        <h2>Hours by requester</h2>
        {requesterTable(L, ctx)}
      </section>
      <section className="panel">
        <h2>Recurring requests</h2>
        {fixTable(L, ctx)}
      </section>
      <section className="panel">
        <h2>Request times</h2>
        {arrivals(L, ctx)}
      </section>
      <section className="panel">
        <h2>Delayed sprint tickets</h2>
        {delayedTable(groups, linked, ctx)}
      </section>
    </>,
  )
}
export function clearPulse(empty = false) {
  renderGrid(
    empty ? (
      <div className="empty" style={{ gridColumn: '1/-1' }}>
        Nothing counted in this period. Choose a longer one above.
      </div>
    ) : null,
  )
}
