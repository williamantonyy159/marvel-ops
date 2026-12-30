import type { WorkLog } from '../../shared/domain.mts'
import type { workTypes as TYPES } from '../../shared/workTypes.mts'
import type { Capacity } from './metrics.mts'
export interface Period {
  rFrom: string
  rTo: string
  capacity: (from: string, to: string) => Capacity
  H: (minutes: number) => string
  pct: (n: number, total: number) => string
  plural: (n: number, w: string) => string
  reportLabel: (name: string) => string
  slabel: (k: string) => string
  pname: (name?: string) => string
  typeParts: (rows: WorkLog[]) => { t: (typeof TYPES)[number]; m: number }[]
  typeTip: (rows: WorkLog[]) => string
  dr: (label: string, test: (l: WorkLog) => boolean) => number
  pd: (s: string) => Date
  pad: (n: number) => string
  ymd: (d: Date) => string
  fd: (s: string) => string
  workdaysFrom: (from: string, to: string) => number
  chartEnd: () => string
  holidaysIn: (s: string, end: string) => string[]
  HOL: Record<string, string>
  teamSize: number
  today: () => string
}
