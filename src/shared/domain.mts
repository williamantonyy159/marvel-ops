export interface Ticket {
  readonly id: string
  readonly no: string | number
  readonly title: string
  readonly status: string
  readonly pic?: string
  readonly team?: string
  readonly memberId?: string
  readonly blocked?: boolean
  readonly kendala?: string
  readonly update?: string
  readonly statusSince?: string | null
  readonly updatedOn?: string | null
  readonly createdOn?: string
  readonly closed?: boolean
  readonly revision?: string
  readonly updatedAt?: string
}

export interface WorkLog {
  id: string
  date: string
  by: string
  memberId?: string
  type: string
  desc: string
  minutes: number
  ticket?: string
  reqBy?: string
  reqTime?: string
  urgent?: boolean
  status?: string
  delayed?: string
  sp?: number | null
  appFix?: string
  notes?: string
  ts?: number
  longOk?: boolean
  revision?: string
  updatedAt?: string
}

export interface Leave {
  person: string
  date: string
  minutes: number
}
export interface MemberPeriod {
  name: string
  team: 'Internal' | 'Outsource'
  minutes: number
  active: boolean
  since: string
}
export interface Directory {
  version: number
  entries: Record<string, MemberPeriod[]>
  changed?: string
}
export interface SprintPlan {
  id?: string
  name: string
  goal: string
  start: string
  end: string
  version: number
  baseline?: {
    version: number
    legacy: boolean
    start: string
    end: string
    estimates: Record<string, number | null>
  }
}
export interface SprintItem {
  ticket: string
  estimate: number | null
  actual: number | null
  sprint?: string
}
export type Note = { ticket: string; author: string; body: string } & (
  | { kind: 'comment'; mention: string; reply: string }
  | { kind: 'task'; done: boolean; due: string; repeat: number }
  | { kind: 'file' }
  | { kind: 'dependency'; target: string }
)
export interface Presence {
  ticket: string
  author: string
}
export interface SavedView {
  name: string
  pic: string
  stageFilter: string
  devOnly: boolean
  blockedOnly: boolean
  dueOnly?: boolean
}

export type TabPermission = 'none' | 'view' | 'edit'
export interface Permissions {
  board: TabPermission
  unplanned: TabPermission
  pulse: boolean
}
export interface AccessRecord {
  email: string
  status: 'approved' | 'denied' | 'pending' | 'editor' | 'viewer'
  memberId?: string | null
  permissions?: Permissions | null
  updatedAt?: { isEqual(other: unknown): boolean }
}
export type ReviewRecord = AccessRecord & { uid: string; team: boolean }
export interface Identity {
  uid: string
  email: string | null
  emailVerified: boolean
  displayName: string | null
}

export const presets = {
  'Board viewer': { board: 'view', unplanned: 'none', pulse: false },
  PM: { board: 'view', unplanned: 'view', pulse: true },
  Outsource: { board: 'edit', unplanned: 'view', pulse: true },
  Internal: { board: 'edit', unplanned: 'edit', pulse: true },
} satisfies Record<string, Permissions>

export function accessFor(record: AccessRecord): Permissions | null {
  if (record.status === 'editor') return { ...presets['Board viewer'], board: 'edit' }
  if (record.status === 'viewer') return presets['Board viewer']
  const p = record.permissions
  const levels: TabPermission[] = ['none', 'view', 'edit']
  if (
    record.status !== 'approved' ||
    !p ||
    !levels.includes(p.board) ||
    !levels.includes(p.unplanned) ||
    typeof p.pulse !== 'boolean'
  )
    return null
  return p
}
