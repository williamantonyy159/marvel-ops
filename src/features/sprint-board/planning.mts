const validDay = (value: string | null | undefined): value is string =>
  !!value &&
  /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
export function dates(start: string, end: string) {
  if (!validDay(start) || !validDay(end) || start > end) return []
  const span = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
  if (span > 366) return []
  return Array.from({ length: span }, (_, i) =>
    new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10),
  )
}
export function metrics(
  rows: Array<{
    estimate: number
    actual: number | null
    status: string | undefined
    statusSince: string | null | undefined
  }>,
  days: string[],
  isWork: (day: string) => boolean,
  today: string,
) {
  const estimate = rows.reduce((n, r) => n + r.estimate, 0)
  const reported = rows.filter((r) => r.actual != null)
  const actual = reported.reduce((n, r) => n + (r.actual ?? 0), 0)
  const difference = reported.reduce((n, r) => n + (r.actual ?? 0) - r.estimate, 0)
  const count = days.filter(isWork).length
  let work = 0,
    unknown = 0
  const done = rows.filter((r) => {
    if (!['Complete', 'Closed'].includes(r.status ?? '')) return false
    if (!validDay(r.statusSince) || r.statusSince > today) {
      unknown++
      return false
    }
    return true
  })
  const series = days.map((day) => {
    if (isWork(day)) work++
    const delivered = done.reduce(
      (n, r) => n + (r.statusSince && r.statusSince <= day ? r.estimate : 0),
      0,
    )
    return {
      day,
      ideal: count ? (estimate * (count - work)) / count : null,
      remaining: day <= today ? estimate - delivered : null,
    }
  })
  return { estimate, actual, difference, reported: reported.length, unknown, series, count }
}
export function forecast<T extends { minutes: number }>({
  available,
  days,
  history,
  logs,
  excluded,
  reserve,
  committed,
}: {
  available: number
  days: number
  history: number
  logs: T[]
  excluded: (log: T) => boolean
  reserve: number | null
  committed: number
}) {
  const counted = logs.filter((l) => !excluded(l))
  const rate =
    history && counted.length
      ? counted.reduce((n, l) => n + Number(l.minutes || 0), 0) / history
      : null
  const interruptions = reserve ?? (rate === null ? null : rate * days)
  const budget = interruptions === null ? null : Math.max(0, available - interruptions)
  return { rate, interruptions, budget, margin: budget === null ? null : budget - committed }
}
