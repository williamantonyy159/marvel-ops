import type { WorkLog } from '../../shared/domain.mts'
export type Entry = WorkLog & { originalLabel?: string }
export interface Filters {
  from: string
  to: string
  query: string
  by: string
  type: string
  status: string
  drill: { label: string; test: (entry: Entry) => boolean } | null
  excluded: (entry: Entry) => boolean
}
export function filteredEntries(
  source: Entry[],
  { from, to, query, by, type, status, drill, excluded }: Filters,
) {
  const q = query.trim().toLowerCase()
  const conditions: Record<string, (l: Entry) => boolean> = {
    open: (l) => l.status === 'In progress',
    urgent: (l) => !!l.urgent,
    long: excluded,
    nofix: (l) => !l.appFix,
  }
  const matches = conditions[status]
  return source.filter(
    (l) =>
      l.date >= from &&
      l.date <= to &&
      (!drill || drill.test(l)) &&
      (!by || l.by === by) &&
      (!type || l.type === type) &&
      (!matches || matches(l)) &&
      (!q || [l.desc, l.ticket, l.reqBy, l.type, l.notes].join(' ').toLowerCase().includes(q)),
  )
}
export function groupEntries(entries: Entry[], shown: number, excluded: Filters['excluded']) {
  const sorted = [...entries].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.ts ?? 0) - (a.ts ?? 0),
  )
  const groups = new Map<string, { minutes: number; rows: Entry[] }>()
  let omitted = 0,
    total = 0
  for (const [index, row] of sorted.entries()) {
    const skip = excluded(row)
    if (skip) omitted++
    const minutes = skip ? 0 : Number(row.minutes || 0)
    total += minutes
    // Day totals include matching entries beyond the current page.
    if (index < shown && !groups.has(row.date)) groups.set(row.date, { minutes: 0, rows: [] })
    const group = groups.get(row.date)
    if (group) {
      group.minutes += minutes
      if (index < shown) group.rows.push(row)
    }
  }
  return { groups, omitted, total }
}
