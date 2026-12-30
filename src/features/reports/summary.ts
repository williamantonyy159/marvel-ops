import { workTypes as TYPES } from '../../shared/workTypes.mts'
import type { WorkLog } from '../../shared/domain.mts'
import type { Period } from './period'
import { sum, groupBy, reqKey, commonest, fixJobs } from './requests.mts'
type Facts = {
  L: WorkLog[]
  min: number
  cap: number
  wd: number
  long: WorkLog[]
  prev: { L: WorkLog[]; span: string; min: number; wd: number } | null
}
interface Summary extends Period {
  facts: Facts
  firstLog: string
  logs: WorkLog[]
  rPreset: string
  shift: (d: string, n: number) => string
  isWork: (d: string) => boolean
  counted: (l: WorkLog[]) => WorkLog[]
  inRange: (from: string, to: string) => WorkLog[]
  holidayBar: () => string
  holidayNote: (from: string, to: string) => string
  leaveState: string
  leave: number
  esc: (s: string) => string
  longQ: (l: WorkLog) => boolean
  dspan: (from: string, to: string) => string
}
// The shared header still accepts markup for every tab. Keep its escaping and drill IDs.
export function pulseSummary({
  facts,
  rFrom,
  rTo,
  firstLog,
  logs,
  rPreset,
  pd,
  ymd,
  shift,
  isWork,
  workdaysFrom,
  counted,
  inRange,
  holidaysIn,
  H,
  pct,
  fd,
  plural,
  esc,
  holidayBar,
  dr,
  longQ,
  typeParts,
  leaveState,
  leave,
  holidayNote,
  reportLabel,
  dspan,
}: Summary) {
  const diffText = (a: number, b: number) => {
    const d = Math.round((a - b) / 6) / 10
    return d ? `${Math.abs(d)}h ${d > 0 ? 'more' : 'less'}` : 'same'
  }
  function compareText(f: Facts) {
    if (rPreset === 'all') return ''
    if (!f.prev) return 'The log doesn’t go back far enough to compare with the period before.'
    const p = f.prev,
      d = diffText(f.min, p.min),
      w = p.wd - f.wd
    return `${d === 'same' ? 'The same as' : d + ' than'} ${p.span} (${H(p.min)}${w ? `, with ${plural(Math.abs(w), (w > 0 ? 'more' : 'fewer') + ' working day')}` : ''}).`
  }
  /* Pace. This week and this month are unfinished, so they get a forecast: hours per working day so far, carried to the
   end of the period, against the whole week or month before. Finished periods compare hours per working day. */
  function paceFacts(f: Facts) {
    if (!f.wd || !f.L.length) return null
    const rate = f.min / f.wd,
      first = firstLog || logs.reduce((a, l) => (l.date && l.date < a ? l.date : a), '9999')
    const judge = (a: number, b: number): 'hi' | 'lo' | 'eq' => {
      const r = a / b
      return r > 1.1 ? 'hi' : r < 0.9 ? 'lo' : 'eq'
    }
    if (rPreset === 'week' || rPreset === 'month') {
      const d = pd(rFrom),
        wk = rPreset === 'week',
        end = wk ? shift(rFrom, 6) : ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))
      const bf = wk ? shift(rFrom, -7) : ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)),
        bt = shift(rFrom, -1)
      let last = end
      while (last >= rFrom && !isWork(last)) last = shift(last, -1)
      const tot = workdaysFrom(rFrom, end),
        bwd = workdaysFrom(bf, bt),
        exp = Math.max(f.min, rate * tot),
        base = first <= bf && bwd ? sum(counted(inRange(bf, bt))) : 0
      const name = wk ? 'last week' : pd(bf).toLocaleDateString('en-GB', { month: 'long' }),
        brate = bwd ? base / bwd : 0
      return {
        live: true as const,
        rate,
        now: f.min,
        exp,
        end: last,
        over: last < rTo,
        base,
        name,
        st: base ? judge(rate, brate) : null,
        brate,
        bwd,
        tot,
        wd: f.wd,
        hols: holidaysIn(rFrom, end).length,
        unit: wk ? 'week' : 'month',
      }
    }
    const p = f.prev,
      base = p && p.wd ? p.min / p.wd : 0
    return {
      live: false as const,
      rate,
      now: rate,
      exp: rate,
      base,
      brate: base,
      name: p ? p.span : '',
      st: base ? judge(rate, base) : null,
      wd: f.wd,
    }
  }
  const rateText = (m: number) => Math.round(m / 6) / 10 + 'h a working day'
  function paceText(p: NonNullable<ReturnType<typeof paceFacts>>) {
    const cmp =
      p.st &&
      {
        hi: `${pct(p.rate - p.brate, p.brate)} higher a day than ${p.name}`,
        lo: `${pct(p.brate - p.rate, p.brate)} lower a day than ${p.name}`,
        eq: `about the same a day as ${p.name}`,
      }[p.st]
    return p.live
      ? (p.over
          ? `${H(p.now)} this ${p.unit}, no working days left`
          : `On pace for ${H(p.exp)} by ${fd(p.end)}`) + (cmp ? ', ' + cmp : '')
      : `${rateText(p.rate)}${cmp ? ', ' + cmp.replace(' a day', '') : ''}`
  }
  function paceBox(f: Facts) {
    const p = paceFacts(f)
    if (!p) return ''
    const mx = Math.max(p.exp, p.base) * 1.04,
      w = (v: number) => Math.min(100, (v / mx) * 100) + '%',
      unit = H
    return `<section class="pace" aria-label="Pace"><h2>Pace</h2><p class="st ${p.st || ''}">${esc(paceText(p))}</p>
  <div class="pbar" aria-hidden="true">${p.live ? `<i class="ex" style="width:${w(p.exp)}"></i>` : ''}<i class="so" style="width:${w(p.now)}"></i>${p.base ? `<i class="mk" style="left:${w(p.base)}"></i>` : ''}</div>
  <ul><li><i class="pk-so"></i>${p.live ? 'Logged so far' : 'This period, per day'} ${unit(p.now)}</li>${p.live ? `<li><i class="pk-ex"></i>Expected ${unit(p.exp)}</li>` : ''}${p.base ? `<li><i class="pk-mk"></i>${esc(p.name.charAt(0).toUpperCase() + p.name.slice(1))}${p.live ? ' total' : ', per day'} ${unit(p.base)}</li>` : ''}</ul>
  <details class="note"><summary>How pace is calculated</summary>${p.live ? `${rateText(p.rate)} so far, over ${plural(p.wd, 'working day')}${isWork(rTo) ? ' with today counted as a full day' : ''}. This ${p.unit} has ${plural(p.tot, 'working day')}${p.hols ? `, with ${plural(p.hols, 'public holiday')} taken out` : ''}.${p.base ? ` ${esc(p.name.charAt(0).toUpperCase() + p.name.slice(1))} had ${p.bwd} and ran at ${rateText(p.brate)}.` : ` There is nothing to compare with in ${esc(p.name)} yet.`}` : 'Hours of unplanned work for each working day in the period.'}</details></section>`
  }
  function pulseBand() {
    const f = facts,
      { L, min, cap, prev, long, wd } = f,
      max = Math.max(min, cap) || 1,
      cmp = compareText(f)
    return `${holidayBar()}<div class="rep"><div><b class="big-n">${H(min)}</b>
  <p class="main">${plural(L.length, 'request')}${cap ? ` · <b>${pct(min, cap)}</b> of team time` : ''}</p>
  ${min ? `<button type="button" class="lk" data-dr="${dr('Counted work', (l) => !longQ(l))}">Explore counted entries →</button>` : ''}
  ${paceBox(f)}</div>
  <div><div class="cap"><div class="sbar">${typeParts(L)
    .filter((p) => p.m)
    .map(
      (p) =>
        `<button type="button" class="pulseSegment" style="flex:${p.m} 0 0;background:var(${p.t.v})" aria-label="Explore ${esc(p.t.n)}, ${H(p.m)}" data-dr="${dr(p.t.n, (l) => l.type === p.t.n)}"></button>`,
    )
    .join(
      '',
    )}${max > min ? `<i style="flex:${max - min} 0 0"></i>` : ''}</div>${cap && min > cap ? `<span class="mark" style="left:${(cap / max) * 100}%"></span>` : ''}</div>
  <div class="axis"><span style="left:0">0h</span>${cap && min > cap ? `<span class="r" style="left:${(cap / max) * 100}%">team time ${Math.round(cap / 60)}h</span>` : `<span class="r" style="left:100%">team time ${Math.round(cap / 60)}h</span>`}</div>
  <table class="tb"><thead><tr><th>Kind of work</th><th class="n">Requests</th><th class="n">Hours</th><th class="n">Share</th>${prev ? `<th class="n">vs ${esc(prev.span)}</th>` : ''}</tr></thead><tbody>${TYPES.map(
    (t) => {
      const E = L.filter((l) => l.type === t.n),
        m = sum(E)
      return `<tr><td><span class="kind"><i class="dot" style="background:var(${t.v})"></i>${E.length ? `<button type="button" class="lk" data-dr="${dr(t.n, (l) => l.type === t.n)}">${t.n}</button>` : t.n}</span></td><td class="n sub">${E.length}</td><td class="n">${H(m)}</td><td class="n sub">${pct(m, min)}</td>${prev ? `<td class="n sub">${diffText(m, sum(prev.L.filter((l) => l.type === t.n)))}</td>` : ''}</tr>`
    },
  ).join('')}</tbody></table>
  <div class="rnote">${cmp ? `<p>${esc(cmp)}</p>` : ''}
  <p class="note">${leaveState !== 'ready' ? 'Leave ' + leaveState + ' · Base hours only' : wd ? `${plural(wd, 'working day')} · ${H(leave)} leave · ${esc(holidayNote(rFrom, rTo))}` : 'No working days'}</p>
  ${long.length ? `<p class="note"><button type="button" class="lk" data-dr="${dr('Not counted: over 8h', longQ)}">${long.length} ${long.length > 1 ? 'entries' : 'entry'} (${H(sum(long))})</button> left out for being over 8h.</p>` : ''}</div></div></div>`
  }

  function text() {
    const f = facts,
      pace = paceFacts(f),
      { L, min, cap } = f,
      ln = (t: string, a: string[]) => (a.length ? ['', t, ...a.map((x) => '- ' + x)] : [])
    const txt = [
      `Unplanned work, ${dspan(rFrom, rTo)}`,
      `${H(min)} from ${plural(L.length, 'request')}, ${leaveState !== 'ready' ? 'leave unavailable.' : cap ? `${pct(min, cap)} of team time (${H(cap)}).` : '0h available.'}`,
      ...(pace ? ['Pace: ' + paceText(pace) + '.'] : []),
      compareText(f),
      ...ln(
        'By kind',
        typeParts(L)
          .filter((p) => p.m)
          .map((p) => `${p.t.n}: ${H(p.m)} (${pct(p.m, min)})`),
      ),
      ...ln(
        'By person',
        groupBy(L, (l) => reportLabel(l.by)).map((r) => `${r.k}: ${H(r.m)}`),
      ),
      ...ln(
        'Top requesters',
        groupBy(L, reqKey)
          .slice(0, 5)
          .map(
            (r) =>
              `${r.k ? commonest(r.E.map((l) => l.reqBy?.trim() ?? '')) : 'No name given'}: ${H(r.m)}, ${plural(r.E.length, 'request')}`,
          ),
      ),
      ...ln(
        'Fix first',
        fixJobs(L)
          .slice(0, 5)
          .map((r) => `${r.n}: ${r.E.length}×, ${H(r.m)}, app fix: ${r.fix || 'not answered'}`),
      ),
      ...(f.long.length
        ? ['', `Not counted: ${plural(f.long.length, 'item')} over 8h (${H(sum(f.long))}).`]
        : []),
    ]
      .filter((x, i) => x || i > 3)
      .join('\n')

    return txt
  }
  return { band: pulseBand, text }
}
