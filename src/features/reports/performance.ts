import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import { refresh, type Checkpoint } from './history.mts'

interface Options {
  canReport: () => boolean
  active: () => boolean
  render: () => void
  read: Database['activityPage']
  norm: (status?: string) => string
  period: () => { rFrom: string; rTo: string; leaveState: string }
  periodFacts: () => { cap: number; min: number }
  elapsed: (start: string, end: string) => number
  H: (n: number) => string
  plural: (n: number, word: string) => string
  RM: string
}
type Snapshot = { checkpoint: Checkpoint | null; loading?: boolean; error?: boolean; time?: string }
export type View = {
  options: Options
  snapshot: Snapshot | null
  monthly: boolean
  load: () => void
  trend: (monthly: boolean) => void
}
export function createPerformance(options: Options, publish: (view: View | null) => void) {
  let snapshot: Snapshot | null = null,
    monthly = false
  function reset() {
    snapshot = null
    monthly = false
    publish(null)
  }
  function trend(value: boolean) {
    monthly = value
    show()
  }
  function show() {
    if (!options.canReport()) {
      reset()
      return
    }
    publish({ options, snapshot, monthly, load, trend })
  }
  async function load() {
    if (!options.canReport() || snapshot?.loading) return
    const state: Snapshot = { loading: true, checkpoint: snapshot?.checkpoint ?? null }
    snapshot = state
    const current = () => snapshot === state && options.canReport()
    show()
    try {
      const next = await refresh(state.checkpoint, options.read, options.norm, current)
      if (!next || !current()) return
      snapshot = {
        checkpoint: next,
        time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      }
    } catch {
      if (!current()) return
      snapshot = { checkpoint: state.checkpoint, error: true }
    }
    if (options.active()) options.render()
  }
  return {
    show,
    reset,
    checkAccess() {
      if (snapshot && !options.canReport()) reset()
    },
    invalidate() {
      if (snapshot) {
        snapshot = { checkpoint: snapshot.checkpoint }
        if (options.active()) options.render()
      }
    },
    earliest(first: string) {
      if (snapshot?.time && snapshot.checkpoint)
        for (const move of snapshot.checkpoint.moves.values())
          if (move.date < first) first = move.date
      return first
    },
  }
}
