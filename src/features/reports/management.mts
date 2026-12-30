import type { Ticket, WorkLog } from '../../shared/domain.mts'
type Facts = { L: WorkLog[]; min: number; cap: number; long: WorkLog[] }
interface Context {
  boardHealth: (board: Ticket[]) => {
    done: Ticket[]
    wait: Ticket[]
    due: Ticket[]
    blocked: Ticket[]
  }
  ARCH: readonly string[]
  today: () => string
  plural: (n: number, word: string) => string
  H: (m: number) => string
  leaveState: string
  pct: (n: number, total: number) => string
  typeParts: (rows: WorkLog[]) => { t: { n: string }; m: number }[]
  sum: (rows: WorkLog[]) => number
}
export function managementSummary(
  board: Ticket[],
  f: Facts,
  from: string,
  to: string,
  context: Context,
) {
  const { boardHealth, ARCH, today, plural, H, leaveState, pct, typeParts, sum } = context
  const c = boardHealth(board)
  const active = board.length - c.done.length
  const entered = (status: string) =>
    c.done.filter(
      (t) => t.status === status && t.statusSince && t.statusSince >= from && t.statusSince <= to,
    ).length
  const lines = [
    `Marvel Ops · ${from} to ${to}`,
    'Tickets that entered their current stage during this period',
    ARCH.map((status) => `${status} · ${entered(status)}`).join('  |  '),
    `Board today (${today()}) · ${active} active, ${c.wait.length} waiting, ${c.due.length} check-ins due, ${c.blocked.length} blocked`,
    '',
    `Unplanned work · ${plural(f.L.length, 'request')}, ${H(f.min)}` +
      (leaveState !== 'ready'
        ? ' (leave unavailable)'
        : f.cap
          ? ` (${pct(f.min, f.cap)} of ${H(f.cap)} available)`
          : ' (0h available)'),
    ...typeParts(f.L)
      .filter((p) => p.m)
      .map((p) => `- ${p.t.n} · ${H(p.m)}`),
  ]
  if (f.long.length)
    lines.push(
      `Excluded pending confirmation · ${plural(f.long.length, 'item')}, ${H(sum(f.long))}`,
    )
  return lines.join('\n')
}
