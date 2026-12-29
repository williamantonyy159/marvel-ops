import type { BoardModel, CardModel } from './board'

export interface GridProps {
  board: BoardModel
  list: boolean
  editable: boolean
  quickEdit: boolean
  toggleMine: () => void
  toggleBlocked: () => void
  toggleDue: () => void
  toggleDev: () => void
  selectStage: (stage: string) => void
  toggleLayout: () => void
  clear: () => void
  create: () => void
  open: (id: string, move: boolean) => void
  quick: (id: string) => void
}
export type GridHandle = (value: GridProps | null) => void

function TicketCard({ row, view }: { row: CardModel; view: GridProps }) {
  const { ticket, health, owner, age, reason, stage, waitingDays } = row
  const { list, editable, open } = view
  const warning = health === 'blocked' ? 'Blocked' : health === 'due' ? 'Check-in due' : ''
  const card = (
    <article
      className="card"
      role="button"
      tabIndex={0}
      data-health={health}
      data-stage={stage.k}
      data-id={ticket.id}
      draggable={editable && !list}
      data-tip={ticket.update || 'No update text yet'}
      onClick={() => open(ticket.id, false)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          open(ticket.id, false)
        }
      }}
    >
      <div className="no">
        {'#' + ticket.no + (list ? ' · ' + stage.k : '')}
        {warning && <strong>{warning}</strong>}
      </div>
      <div className="tt">{ticket.title}</div>
      {reason && <div className="kd">{reason}</div>}
      <div className="ft">
        <span>{owner}</span>
        {waitingDays === null ? (
          <span>{age === null ? 'Stage age unknown' : age + 'd in stage'}</span>
        ) : (
          <span className="aging" title={'Stage threshold: ' + view.board.limit + ' working days'}>
            Waiting {waitingDays} workdays
          </span>
        )}
      </div>
    </article>
  )
  const quick = editable && view.quickEdit
  if (!list && !quick) return card
  return (
    <div className={list ? 'priorityRow' : 'quickRow'}>
      {card}
      {quick && (
        <button
          className="quickTicket"
          aria-label={'Quick edit ticket ' + ticket.no}
          aria-haspopup="dialog"
          title="Change owner, stage or blocker"
          data-id={ticket.id}
          onClick={() => view.quick(ticket.id)}
        >
          •••
        </button>
      )}
      {list && editable && (
        <button
          className="lk moveTicket"
          data-id={ticket.id}
          aria-label={'Move ticket ' + ticket.no}
          onClick={() => open(ticket.id, true)}
        >
          Move
        </button>
      )}
    </div>
  )
}

export function TicketGrid({ view }: { view: GridProps | null }) {
  if (!view || !view.board.rows.length) return null
  const { rows, lanes, filters } = view.board
  const card = (row: CardModel) => <TicketCard key={row.ticket.id} row={row} view={view} />
  if (view.list) return rows.map(card)
  const empty = filters.length ? 'No matches' : view.editable ? 'Drop a card here' : 'No tickets'
  return lanes.map((stage) => {
    const items = rows.filter((row) => row.stage === stage)
    return (
      <section
        key={stage.k}
        className={'col k-' + stage.kind}
        data-s={stage.k}
        data-count={items.length}
      >
        <header>
          <h3>
            {stage.k}
            <b>{items.length}</b>
          </h3>
          <small>{stage.sub}</small>
        </header>
        <div className="cards">
          {items.length ? items.map(card) : <div className="empty">{empty}</div>}
        </div>
      </section>
    )
  })
}
