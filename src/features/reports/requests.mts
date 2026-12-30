import type { WorkLog } from '../../shared/domain.mts'
export const sum = (rows: WorkLog[]) => rows.reduce((n, l) => n + (Number(l.minutes) || 0), 0)
export function groupBy(rows: WorkLog[], key: (l: WorkLog) => string) {
  const groups = new Map<string, WorkLog[]>()
  for (const row of rows) {
    const k = key(row),
      group = groups.get(k) ?? []
    group.push(row)
    groups.set(k, group)
  }
  return [...groups]
    .map(([k, E]) => ({ k, E, m: sum(E) }))
    .sort((a, b) => b.m - a.m || b.E.length - a.E.length)
}
export function commonest(values: string[]) {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
export const reqKey = (l: WorkLog) => (l.reqBy || '').trim().toLowerCase()
// the same job logged twice often differs only by a policy or ticket number
export const jobKey = (l: WorkLog) => {
  const k = String(l.desc || '')
    .toLowerCase()
    .replace(/\S*\d\S*/g, ' ')
    .replace(/[^\p{L}]+/gu, ' ')
    .trim()
  return k.length > 3
    ? k
    : String(l.desc || '')
        .toLowerCase()
        .trim()
}
const FIXES = ['Yes', 'Maybe', 'No']
const fixAnswer = (E: WorkLog[]) => {
  const a = FIXES.find((a) => E.some((l) => l.appFix === a)),
    n = E.filter((l) => l.appFix === a).length
  return a ? (n < E.length ? `${a} (${n} of ${E.length})` : a) : ''
}
// a job whose only answers are No isn't a candidate
export const fixJobs = (L: WorkLog[]) =>
  groupBy(L, jobKey)
    .filter((r) => (r.E.length > 1 || r.E[0]!.appFix === 'Yes') && !fixAnswer(r.E).startsWith('No'))
    .slice(0, 7)
    .map((r) => ({
      ...r,
      n:
        r.E.length > 1
          ? commonest(
              r.E.map(
                (l) =>
                  String(l.desc)
                    .replace(/\s*\S*\d\S*/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim() || l.desc,
              ),
            )
          : r.E[0]!.desc,
      fix: fixAnswer(r.E),
    }))
