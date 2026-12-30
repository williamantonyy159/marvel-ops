import type { WorkLog } from '../../shared/domain.mts'
import { workTypes as TYPES } from '../../shared/workTypes.mts'
import type { Period } from './period'
import { sum } from './requests.mts'
export function hoursChart(L: WorkLog[], ctx: Period) {
  const {
    rFrom: from,
    rTo: to,
    pd,
    ymd,
    chartEnd,
    capacity,
    workdaysFrom,
    fd,
    holidaysIn,
    H,
    HOL,
    plural,
    pct,
    typeTip,
    today,
    dr,
    typeParts,
    teamSize,
  } = ctx
  const weekly = (pd(to).getTime() - pd(from).getTime()) / 864e5 > 35,
    u = weekly ? 'week' : 'day'
  function buckets(from: string, to: string, weekly: boolean) {
    const out = []
    const d = pd(from),
      e = pd(to)
    if (weekly) d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    while (d <= e) {
      const s = ymd(d)
      const n = new Date(d)
      n.setDate(n.getDate() + (weekly ? 7 : 1))
      const end = ymd(new Date(n.getTime() - 864e5))
      out.push({
        s,
        end,
        lab: weekly
          ? pd(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
          : pd(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }),
        wk: !weekly && (d.getDay() === 0 || d.getDay() === 6),
      })
      d.setTime(n.getTime())
    }
    return out
  }

  const wd = workdaysFrom(from, to),
    avg = wd ? (sum(L) / wd) * (weekly ? 5 : 1) : 0
  type Bucket = ReturnType<typeof buckets>[number]
  const colCap = (b: Bucket) =>
    capacity(b.s < from ? from : b.s, weekly && b.end > to ? to : b.end).total
  const bs = buckets(from, weekly ? to : chartEnd(), weekly).map((b) => {
    const E = L.filter((l) => l.date >= b.s && l.date <= b.end)
    return { ...b, E, tot: sum(E), cap: colCap(b) }
  })
  const peak = bs.filter((b) => b.s <= to).reduce((a, b) => (b.tot > a.tot ? b : a))
  const capM = Math.max(0, ...bs.map((b) => b.cap)),
    top = Math.max(...bs.map((b) => b.tot))
  const need = Math.max(capM * 1.08, top * 1.08) / 60,
    step =
      [0.5, 1, 2, 4, 5, 6, 8, 10, 20, 30, 40, 50, 100, 200, 500].find((x) => need / x <= 5) || 1000,
    ymax = need * 60
  const grid = []
  for (let v = 0; v <= ymax / 60 + 0.001; v += step) grid.push(v)
  const n = bs.length,
    every = Math.ceil(n / 7)
  // one dashed line for each run of columns with the same team time
  const runs: { c: number; i: number; n: number }[] = []
  bs.forEach((b, i) => {
    const c = b.cap,
      l = runs.at(-1)
    if (l && l.c === c) l.n++
    else runs.push({ c, i, n: 1 })
  })
  const lab = (b: Bucket, i: number) =>
    n <= 10
      ? b.lab
      : weekly
        ? i % every
          ? ''
          : b.lab
        : pd(b.s).getDay() === 1
          ? pd(b.s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
          : ''

  const first = bs.findIndex((b) => b.E.length)
  return (
    <section className="panel w8">
      <h2>Hours by {u}</h2>
      <p className="muted">Select a bar to open the matching work log.</p>
      <p className="lead">
        Busiest: <b>{weekly ? 'week of ' + peak.lab : fd(peak.s)}</b>, {H(peak.tot)}
        {peak.cap
          ? ', or ' + pct(peak.tot, peak.cap) + ' of the team’s ' + H(peak.cap) + ' that ' + u
          : ''}
        .
      </p>
      <div className="cc">
        {grid.map((v) => (
          <div key={v} className="gl" style={{ bottom: ((v * 60) / ymax) * 100 + '%' }}>
            <span>{v}h</span>
          </div>
        ))}
        {avg ? <div className="avgl" style={{ bottom: (avg / ymax) * 100 + '%' }} /> : null}
        <div className="cols">
          {bs.map((b, i) => {
            const name = weekly ? 'Week of ' + b.lab : fd(b.s),
              hs = holidaysIn(b.s, b.end),
              cp = b.cap,
              off = !weekly && hs.length,
              t =
                name +
                '\n' +
                H(cp) +
                ' available\n' +
                (hs.length
                  ? (weekly
                      ? plural(hs.length, 'public holiday')
                      : 'Public holiday: ' + HOL[hs[0]!]) + '\n'
                  : '') +
                (b.E.length
                  ? plural(b.E.length, 'request') +
                    ', ' +
                    H(b.tot) +
                    (cp
                      ? ' (' + pct(b.tot, cp) + ' of the team’s ' + (weekly ? 'week' : 'day') + ')'
                      : '') +
                    '\n' +
                    typeTip(b.E)
                  : b.s > today()
                    ? 'Still to come'
                    : 'Nothing logged')

            const props = { 'aria-label': t.replaceAll('\n', ', '), 'data-tip': t }
            if (off && !b.E.length)
              return (
                <div key={b.s} className="c hol" role="img" {...props}>
                  {n <= 10 ? (
                    <em>
                      <span>Holiday</span>
                    </em>
                  ) : null}
                </div>
              )
            return (
              <button
                key={b.s}
                type="button"
                className={off ? 'c hol' : 'c'}
                tabIndex={i === first ? 0 : -1}
                disabled={!b.E.length}
                data-dr={b.E.length ? dr(name, (l) => l.date >= b.s && l.date <= b.end) : undefined}
                {...props}
              >
                {typeParts(b.E)
                  .filter((p) => p.m)
                  .map((p) => (
                    <i
                      key={p.t.n}
                      style={{
                        height: 'calc(' + (p.m / ymax) * 100 + '% - 2px)',
                        background: 'var(' + p.t.v + ')',
                      }}
                    />
                  ))}
                {b.tot && (n <= 7 || b.tot === top) ? (
                  <span className="v" style={{ bottom: (b.tot / ymax) * 100 + '%' }}>
                    {H(b.tot)}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
        {runs
          .filter((r) => r.c)
          .map((r) => (
            <div
              className="capc"
              key={r.i}
              style={{
                left: (r.i / n) * 100 + '%',
                width: (r.n / n) * 100 + '%',
                bottom: (r.c / ymax) * 100 + '%',
              }}
            />
          ))}
        <div className="capl" style={{ bottom: (capM / ymax) * 100 + '%' }}>
          <span>
            before leave · full team {u} {H(capM)} ({teamSize} people × {weekly ? 40 : 8}h)
            {weekly && bs.some((b) => holidaysIn(b.s, b.end).length)
              ? ', less in holiday weeks'
              : ''}
          </span>
        </div>
      </div>
      <div className="cx" aria-hidden="true">
        {bs.map((b, i) => (
          <span key={b.s} className={b.s <= today() && today() <= b.end ? 'td' : ''}>
            {lab(b, i)}
          </span>
        ))}
      </div>
      <div className="leg">
        {TYPES.map((t) => (
          <span key={t.n}>
            <i className="dot" style={{ background: 'var(' + t.v + ')' }} />
            {t.n}
          </span>
        ))}
        {avg ? (
          <span>
            <i className="ln" />
            Average pace {H(avg)} a {weekly ? '5-day week' : 'working day'}
          </span>
        ) : null}
        {!weekly && holidaysIn(from, chartEnd()).length ? (
          <span>
            <i className="hsw" />
            Public holiday
          </span>
        ) : null}
      </div>
    </section>
  )
}
