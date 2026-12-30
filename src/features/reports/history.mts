import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
type ReadPage = Database['activityPage']
type Page = Awaited<ReturnType<ReadPage>>
type Event = Page['events'][number]
type Normalize = (status?: string) => string
type Move = NonNullable<ReturnType<typeof transition>>
export type Delivery = { id: string; date: string; person: string; cycle: number | null }
export type Checkpoint = {
  since: Event['at'] | null
  moves: Map<string, Move>
  byId: Map<string, { no: string | number; title: string }>
}
// Only keep the fields needed for the report, never editor identities or work notes.

const jakarta = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' })
const valid = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s)
const done = (s: string) => s === 'Complete' || s === 'Closed'

export function transition(event: Event, normalize: Normalize) {
  if (event.kind !== 'tickets' || !event.after || event.restoredFrom) return null
  const before = normalize(event.before?.status)
  const after = normalize(event.after.status)
  if (!after || before === after) return null
  const date =
    'statusSince' in event.after && valid(event.after.statusSince)
      ? event.after.statusSince
      : jakarta.format(event.at.toDate())
  const since = event.before && 'statusSince' in event.before ? event.before.statusSince : undefined
  return {
    id: event.recordId,
    before,
    after,
    date,
    since: valid(since) ? since : null,
    person: ('pic' in event.after && event.after.pic) || 'Unassigned',
  }
}

// Input is chronological. Keep the first observed completion across reopenings.
export function analyze(
  changes: Move[],
  currentIds: Pick<Map<string, unknown>, 'has'>,
  from: string,
  to: string,
  days: (start: string, end: string) => number,
) {
  const completed = new Set<string>(),
    starts = new Map<string, string>(),
    stages = new Map<string, { name: string; count: number; total: number; slow: Set<string> }>(),
    deliveries: Delivery[] = []
  for (const { id, before, after, since, date, person } of changes) {
    if (!currentIds.has(id)) continue
    const selected = date >= from && date <= to
    if (done(before)) completed.add(id)
    if (before && !done(before) && since && since <= date) {
      if (before === 'On Development' && !starts.has(id)) starts.set(id, since)
      if (selected) {
        if (!stages.has(before))
          stages.set(before, { name: before, count: 0, total: 0, slow: new Set() })
        const stage = stages.get(before)!,
          duration = days(since, date)
        stage.total += duration
        stage.count++
        if (duration >= 3) stage.slow.add(id)
      }
    }
    if (after === 'On Development' && !starts.has(id)) starts.set(id, date)
    if (done(after) && !completed.has(id)) {
      completed.add(id)
      // Creation in an already completed state is not an observed delivery.
      if (!before || !selected) continue
      const start = starts.get(id)
      deliveries.push({
        id,
        date,
        person,
        cycle: start && start <= date ? days(start, date) : null,
      })
    }
  }
  const ranked = [...stages.values()].sort((a, b) => b.slow.size - a.slow.size || b.total - a.total)
  return { deliveries, stages: ranked }
}

export function series(deliveries: Delivery[], from: string, to: string, monthly: boolean) {
  const d = new Date(from)
  if (monthly) d.setUTCDate(1)
  else d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  const rows = []
  let i = 0
  const sorted = [...deliveries].sort((a, b) => a.date.localeCompare(b.date))
  while (d.getTime() <= Date.parse(to)) {
    const key = d.toISOString().slice(0, monthly ? 7 : 10)
    if (monthly) d.setUTCMonth(d.getUTCMonth() + 1)
    else d.setUTCDate(d.getUTCDate() + 7)
    const start = i
    while (i < sorted.length && Date.parse(sorted[i]!.date) < d.getTime()) i++
    rows.push({ key, count: i - start })
  }
  return rows
}
// The immutable audit stream is ordered newest first. Only commit a new checkpoint
// once every page has arrived. Replaying the boundary is idempotent by event ID.
export async function refresh(
  previous: Checkpoint | null | undefined,
  read: ReadPage,
  normalize: Normalize,
  current: () => boolean,
): Promise<Checkpoint | null> {
  const since = previous?.since ?? null
  let cursor: Page['cursor'] = null,
    kind: 'tickets' | null = 'tickets',
    newest = since
  const delta = []
  do {
    let page: Page
    try {
      page = await read(cursor, 200, kind, since)
    } catch (error) {
      if (
        cursor ||
        !(error && typeof error === 'object' && 'code' in error) ||
        error.code !== 'failed-precondition' ||
        !current()
      )
        throw error
      kind = null // Index building. Keep the timestamp constraint on every page.
      page = await read(null, 200, kind, since)
    }
    if (!current()) return null
    for (const event of page.events) {
      if (event.kind !== 'tickets') continue
      if (!delta.length) newest = event.at
      const { id, recordId, after, undoOf } = event
      delta.push({
        id,
        recordId,
        undoOf,
        ticket: after && {
          no: 'no' in after ? after.no : recordId,
          title: 'title' in after ? after.title : '',
        },
        move: undoOf ? null : transition(event, normalize),
      })
    }
    cursor = page.cursor
  } while (cursor)

  const moves = new Map(previous?.moves)
  const byId = new Map(previous?.byId)
  const undone = new Set(delta.map((e) => e.undoOf).filter(Boolean))
  for (const e of delta.reverse()) {
    if (e.ticket) byId.set(e.recordId, e.ticket)
    else byId.delete(e.recordId)
    if (e.undoOf) moves.delete(e.undoOf)
    // Reinsert overlaps in server order, including ties across page boundaries.
    moves.delete(e.id)
    if (e.move && !undone.has(e.id)) moves.set(e.id, e.move)
  }
  return { since: newest, moves, byId }
}
