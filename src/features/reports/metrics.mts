import type { Ticket, WorkLog, SprintItem, SprintPlan, Note } from '../../shared/domain.mts'
import type { Delivery } from './history.mts'
type ReportLog = Pick<WorkLog, 'type' | 'desc' | 'minutes' | 'date' | 'by'>
export interface Capacity {
  total: number
  people: { name: string; available: number }[]
}
interface Comparison {
  count: number
  planned: number
  reported: number
  matched: number
  actual: number
  scope?: {
    added: string[]
    removed: string[]
    changed: { id: string; from: number | null; to: number | null | undefined }[]
    original: number
    finished: number
    missing: number
    minutes: number
  }
}

export const key = (s: string) =>
  String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function groups<T, K>(rows: T[], by: (row: T) => K) {
  const map = new Map<K, T[]>()
  for (const row of rows) {
    const k = by(row)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(row)
  }
  return [...map.entries()]
}
export function cycle(rows: Note[], from: string, to: string) {
  const seen = new Set(),
    stack = [to]
  const edges = new Map(
    groups(
      rows.filter((x) => x.kind === 'dependency'),
      (r) => r.ticket,
    ),
  )
  while (stack.length) {
    const id = stack.pop()!
    if (id === from) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const edge of edges.get(id) || []) stack.push(edge.target)
  }
  return false
}
export function nextDue(
  due: string,
  days: number,
  today: string,
  shift: (d: string, n: number) => string,
) {
  const late = Math.floor((Date.parse(today) - Date.parse(due)) / 86400000)
  return shift(due, days * Math.max(1, Math.floor(late / days) + 1))
}
export const delivered = (t?: Ticket) => ['Complete', 'Closed'].includes(t?.status ?? '')
export function risk(
  active: Ticket[],
  work: Note[],
  today: string,
  age: (date: string) => number,
  limit: number,
  all = active,
) {
  const board = new Map(all.map((t) => [t.id, t]))
  const byTicket = new Map(groups(work, (r) => r.ticket))
  return active
    .map((t) => {
      const reasons = []
      if (t.blocked) reasons.push(t.kendala || 'Blocked')
      const days = t.statusSince ? age(t.statusSince) : null
      if (days !== null && days >= limit) reasons.push(days + ' working days in ' + t.status)
      if (!t.updatedOn || age(t.updatedOn) >= 2) reasons.push('Review last update')
      for (const row of byTicket.get(t.id) || []) {
        if (row.kind === 'task' && !row.done && row.due && row.due <= today)
          reasons.push('Due ' + row.due + ' · ' + row.body)
        if (row.kind === 'dependency' && !delivered(board.get(row.target)))
          reasons.push('Waiting on #' + row.target)
      }
      return { t, reasons, days }
    })
    .filter((r) => r.reasons.length)
    .sort(
      (a, b) =>
        Number(b.t.blocked) - Number(a.t.blocked) ||
        b.reasons.length - a.reasons.length ||
        (b.days || 0) - (a.days || 0),
    )
}
export function sprint({
  items,
  board,
  days,
  elapsed,
  available,
  logs,
}: {
  items: SprintItem[]
  board: Ticket[]
  days: number
  elapsed: number
  available: Capacity
  logs: ReportLog[]
}) {
  const map = new Map(board.map((t) => [t.id, t]))
  const rows = items.map((i) => ({ ...i, t: map.get(i.ticket) }))
  const sum = <T,>(a: T[], k: keyof T) => a.reduce((n, x) => n + (Number(x[k]) || 0), 0)
  const done = rows.filter((x) => delivered(x.t))
  const total = sum(rows, 'estimate'),
    finished = sum(done, 'estimate')
  const used = sum(logs, 'minutes')
  const owners = available.people
    .map((p) => {
      const tasks = rows.filter((x) => x.t?.pic === p.name)
      const planned = sum(tasks, 'estimate')
      const interrupted = sum(
        logs.filter((l) => l.by === p.name),
        'minutes',
      )
      return { ...p, planned, interrupted, margin: p.available - planned - interrupted }
    })
    .sort((a, b) => a.margin - b.margin)
  return {
    rows,
    done,
    total,
    finished,
    used,
    owners,
    actual: sum(rows, 'actual'),
    measured: rows.filter((i) => i.actual != null).length,
    forecast:
      elapsed > 0 && days > 0 ? Math.min(total, Math.round((finished * days) / elapsed)) : null,
    unknown: rows.filter((i) => !i.t).length,
  }
}
export function incidents(logs: ReportLog[]) {
  return groups(
    logs.filter((x) => x.type === 'Production case' && key(x.desc)),
    (x) => key(x.desc),
  )
    .filter(([, list]) => list.length > 1)
    .map(([, list]) => ({
      label: list[0]!.desc,
      count: list.length,
      minutes: list.reduce((n, l) => n + Number(l.minutes), 0),
    }))
    .sort((a, b) => b.minutes - a.minutes)
}
export function comparison(plan: SprintPlan, items: SprintItem[], board: Ticket[]) {
  const base = plan.baseline,
    byId = new Map(board.map((t) => [t.id, t]))
  const paired = items.filter((r) => r.actual != null)
  const sum = (rows: SprintItem[], k: 'estimate' | 'actual') =>
    rows.reduce((n, r) => n + (r[k] ?? 0), 0)
  const result: Comparison = {
    count: items.length,
    planned: sum(items, 'estimate'),
    reported: paired.length,
    matched: sum(paired, 'estimate'),
    actual: sum(paired, 'actual'),
  }
  if (!base) return result
  const original = Object.entries(base.estimates || {})
  if (
    !original.every(
      ([id, n]) =>
        /^\d{1,32}$/.test(id) && n !== null && Number.isInteger(n) && n > 0 && n <= 525600,
    )
  )
    return result
  const current = new Map(items.map((r) => [r.ticket, r.estimate]))
  const changed = original
    .filter(([id, n]) => current.has(id) && current.get(id) !== n)
    .map(([id, n]) => ({ id, from: n, to: current.get(id) }))
  const added = items.filter((r) => !Object.hasOwn(base.estimates, r.ticket)).map((r) => r.ticket)
  const removed = original.filter(([id]) => !current.has(id)).map(([id]) => id)
  const finished = original.filter(([id]) => delivered(byId.get(id)))
  result.scope = {
    added,
    removed,
    changed,
    original: original.length,
    finished: finished.length,
    missing: original.filter(([id]) => !byId.has(id)).length,
    minutes: original.reduce((n, [, v]) => n + (v ?? 0), 0),
  }
  return result
}
export function escalations(active: Ticket[], work: Note[], board: Ticket[]) {
  const byId = new Map(board.map((t) => [t.id, t])),
    rows = []
  const deps = new Map(
    groups(
      work.filter((x) => x.kind === 'dependency'),
      (x) => x.ticket,
    ),
  )
  for (const t of active) {
    if (delivered(t)) continue
    if (t.blocked)
      rows.push({
        ticket: t.id,
        owner: t.pic || 'Unassigned',
        action: t.kendala || 'Clarify blocker',
      })
    for (const edge of deps.get(t.id) || []) {
      const target = byId.get(edge.target)
      if (!delivered(target))
        rows.push({
          ticket: t.id,
          owner: target?.pic || 'Unassigned',
          action: (target ? 'Resolve #' : 'Check missing #') + edge.target,
        })
    }
  }
  return rows
}
export function confidence(
  m: ReturnType<typeof sprint>,
  days: number,
  elapsed: number,
  blocks: number,
) {
  if (!m.total || m.unknown) return 'Unknown · incomplete scope'
  if (m.finished === m.total) return 'Complete now'
  if (!days || !elapsed) return 'Unknown · no elapsed working days'
  if (elapsed >= days) return 'At risk · scope remains on or after the last working day'
  if (blocks) return 'At risk · unresolved blockers'
  if (m.owners.some((p) => p.margin < 0)) return 'At risk · over capacity'
  return m.finished * days >= m.total * elapsed ? 'On pace' : 'Behind pace'
}
export function monthWindow(month: string) {
  if (!/^[2-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Invalid month')
  const y = Number(month.slice(0, 4)),
    m = Number(month.slice(5))
  const date = (offset: number, day: number) =>
    new Date(Date.UTC(y, m - 1 + offset, day)).toISOString().slice(0, 10)
  return Array.from({ length: 6 }, (_, i) => ({ start: date(i - 5, 1), end: date(i - 4, 0) }))
}
export function trends(
  periods: ReturnType<typeof monthWindow>,
  deliveries: Delivery[],
  logs: ReportLog[],
) {
  return periods.map(({ start, end }) => {
    const inRange = (r: { date: string }) => r.date >= start && r.date <= end
    const jobs = deliveries.filter(inRange),
      cycles = jobs.map((d) => d.cycle).filter((n): n is number => n !== null && Number.isFinite(n))
    const entries = logs.filter(inRange)
    return {
      month: start.slice(0, 7),
      delivered: jobs.length,
      samples: cycles.length,
      cycle: cycles.length
        ? Math.round((10 * cycles.reduce((a, b) => a + b, 0)) / cycles.length) / 10
        : null,
      requests: entries.length,
      minutes: entries.reduce((a, b) => a + Number(b.minutes), 0),
    }
  })
}
