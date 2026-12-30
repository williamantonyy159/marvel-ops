import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import type { Ticket } from '../../shared/domain.mts'

type Source = Pick<Database, 'watchTickets' | 'allTickets'>
interface Options {
  stages: readonly string[]
  normalize: (ticket: Ticket) => Ticket
  publish: (tickets: Ticket[]) => void
  failed: () => void
  readFailed: () => void
  readOnce: (scope: object, load: () => Promise<Ticket[]>) => Promise<Ticket[]>
}

// Full-board reads and optimistic moves belong to the active listener, including
// when a role change reconnects the same account.
export function createBoardSession({
  stages,
  normalize,
  publish,
  failed,
  readFailed,
  readOnce,
}: Options) {
  let active: { db: Source } | null = null
  function subscribe(db: Source) {
    const scope = { db }
    active = scope
    const stop = db.watchTickets(
      stages,
      false,
      null,
      (rows) => {
        if (active === scope) publish(rows.map(normalize))
      },
      () => {
        if (active !== scope) return
        active = null
        failed()
      },
    )
    return () => {
      if (active === scope) active = null
      stop()
    }
  }
  async function complete() {
    const scope = active
    if (!scope) return null
    try {
      const rows = await readOnce(scope, () => scope.db.allTickets())
      return active === scope ? rows.map(normalize) : null
    } catch {
      if (active === scope) readFailed()
      return null
    }
  }
  return { subscribe, complete, current: () => active }
}
