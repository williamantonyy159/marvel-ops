import type { Ticket } from '../../shared/domain.mts'
type Watch = (numbers: string[], next: (rows: Ticket[]) => void, error: () => void) => () => void
type Subscription = { key: string; rows: Ticket[]; stop?: () => void }
export function delayedTickets(watch: Watch, render: () => void) {
  let current: Subscription | null = null
  function stop() {
    const previous = current
    current = null
    previous?.stop?.()
  }
  function linked(
    groups: { k: string }[],
    tickets: Ticket[],
    canBoard: boolean,
    ticketRow: (t: Ticket) => Ticket,
  ) {
    if (!canBoard) {
      stop()
      return []
    }
    const numbers = groups
      .slice(0, 8)
      .map((r) => r.k)
      .filter((no) => !tickets.some((t) => t.no === no || t.id === no))
    const key = JSON.stringify(numbers)
    if (current?.key !== key) {
      stop()
      if (numbers.length) {
        const subscription: Subscription = { key, rows: [] }
        current = subscription
        const receive = (rows: Ticket[]) => {
          if (current !== subscription) return
          subscription.rows = rows
          render()
        }
        const unsubscribe = watch(numbers, receive, () => receive([]))
        if (current === subscription) subscription.stop = unsubscribe
        else unsubscribe()
      }
    }
    return tickets.concat(current?.rows.map(ticketRow) ?? [])
  }
  return { linked, stop }
}
