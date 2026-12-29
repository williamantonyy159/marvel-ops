export const stages = [
  { k: 'Dev Queue', kind: 'wait', sub: 'waiting to start' },
  { k: 'On Development', kind: 'dev', sub: 'dev working' },
  { k: 'SIT', kind: 'dev', sub: 'dev working' },
  { k: 'UAT Queue', kind: 'wait', sub: 'waiting on user' },
  { k: 'UAT', kind: 'wait', sub: 'waiting on user' },
  { k: 'Sign Off', kind: 'wait', sub: 'waiting on user' },
  { k: 'Deploy Request', kind: 'wait', sub: 'waiting on approver' },
  { k: 'Deploy Approval', kind: 'wait', sub: 'waiting on approver' },
] as const

export const archive = ['Review', 'Complete', 'Closed'] as const
type Stage = (typeof stages)[number]
type Health = 'blocked' | 'due' | 'fresh' | 'wait' | 'done'
const priority: Record<Health, number> = { blocked: 0, due: 1, fresh: 2, wait: 3, done: 4 }

// Firestore records are normalized by the controller before reaching this view.
export interface Ticket {
  readonly id: string
  readonly no: string | number
  readonly title: string
  readonly status: string
  readonly pic?: string
  readonly blocked?: boolean
  readonly kendala?: string
  readonly update?: string
  readonly statusSince?: string | null
  readonly updatedOn?: string | null
}

interface Calendar {
  since: (date: string) => number
  wdays: (date: string) => number
  ago: (date: string) => string
}

export function ticketHealth(ticket: Ticket, wdays: Calendar['wdays']): Health {
  if (archive.some((name) => name === ticket.status)) return 'done'
  if (ticket.blocked) return 'blocked'
  if (!stages.some((stage) => stage.k === ticket.status && stage.kind === 'dev')) return 'wait'
  return !ticket.updatedOn || wdays(ticket.updatedOn) >= 2 ? 'due' : 'fresh'
}

export interface BoardInput extends Calendar {
  tickets: readonly Ticket[]
  pic: string
  stageFilter: string
  devOnly: boolean
  blockedOnly: boolean
  dueOnly: boolean
  mine: string | undefined
  limit: number
  pname: (name: string) => string
}

export interface CardModel {
  ticket: Ticket
  health: Health
  stage: Stage
  owner: string
  reason: string
  age: number | null
  waitingDays: number | null
}

export function selectBoard(input: BoardInput) {
  const { pic, stageFilter, devOnly, blockedOnly, dueOnly, since, wdays, ago } = input
  const filters = [
    pic,
    blockedOnly && 'Blocked',
    dueOnly && 'Check-in due',
    stageFilter,
    devOnly && 'Dev stages',
  ].filter(Boolean)
  const lanes = stages.filter(
    (s) => (!stageFilter || s.k === stageFilter) && (!devOnly || s.kind === 'dev'),
  )
  const counts = { active: 0, mine: 0, blocked: 0, due: 0 }
  const stageCounts = new Map<string, number>()
  const rows: CardModel[] = []

  for (const ticket of input.tickets) {
    const health = ticketHealth(ticket, wdays)
    if (health === 'done') continue
    counts.active++
    if (ticket.pic === input.mine) counts.mine++
    if (health === 'blocked') counts.blocked++
    if (health === 'due') counts.due++
    if (
      (pic && ticket.pic !== pic) ||
      (blockedOnly && health !== 'blocked') ||
      (dueOnly && health !== 'due')
    )
      continue
    stageCounts.set(ticket.status, (stageCounts.get(ticket.status) ?? 0) + 1)
    const stage = lanes.find((s) => s.k === ticket.status)
    if (!stage) continue
    const days =
      ticket.statusSince && stage.kind === 'wait' && stage.k !== 'Dev Queue'
        ? wdays(ticket.statusSince)
        : null
    const last = ticket.updatedOn ? 'Last check-in ' + ago(ticket.updatedOn) : 'No check-in yet'
    rows.push({
      ticket,
      health,
      stage,
      owner: ticket.pic ? input.pname(ticket.pic) : 'Unassigned',
      reason: ticket.blocked ? ticket.kendala || '' : health === 'due' ? last : '',
      age: ticket.statusSince ? since(ticket.statusSince) : null,
      waitingDays: days !== null && days >= input.limit ? days : null,
    })
  }
  const elapsed = ({ ticket }: CardModel) => (ticket.updatedOn ? since(ticket.updatedOn) : 99)
  rows.sort((a, b) => priority[a.health] - priority[b.health] || elapsed(b) - elapsed(a))
  return {
    counts,
    filters,
    lanes,
    stageCounts,
    rows,
    limit: input.limit,
    mine: input.mine,
    mineOnly: !!input.mine && pic === input.mine,
    blockedOnly,
    dueOnly,
    stageFilter,
    devOnly,
  }
}

export type BoardModel = ReturnType<typeof selectBoard>
