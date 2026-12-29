import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import { stages } from './board'
import { LaneNavigation } from './LaneNavigation'
import { TicketGrid, type GridHandle, type GridProps } from './TicketGrid'

import { Planner, type PlannerHandle } from './PlannerPanel'
export function Sprint({ grid, planner }: { grid: Ref<GridHandle>; planner: Ref<PlannerHandle> }) {
  const [view, setView] = useState<GridProps | null>(null)
  const container = useRef<HTMLDivElement>(null)
  useImperativeHandle(grid, () => setView, [])
  const board = view?.board
  const counts = board?.counts
  return (
    <>
      <section className="view" id="v-board" hidden>
        <div className="sprintTitle">
          <h2>
            Sprint <span id="activeCount">{counts && counts.active + ' active'}</span>
          </h2>
          <div id="sprintViews" role="group" aria-label="Sprint views">
            <button className="chip" data-mode="board" aria-pressed="true">
              Board
            </button>
            <button className="chip" data-mode="today" id="todayTab" aria-pressed="false">
              Today
            </button>
            <button className="chip" data-mode="plan" aria-pressed="false" id="planTab">
              Plan
            </button>
            <button className="chip" data-mode="insights" aria-pressed="false" id="insightsTab">
              Insights
            </button>
          </div>
          <button className="btn pri" id="newT" hidden={!view?.editable} onClick={view?.create}>
            New ticket
          </button>
        </div>
        <div id="reportsPane" hidden>
          <section id="insights" aria-label="Board insights" hidden>
            <div className="bar" id="insightMenu">
              <button
                type="button"
                className="chip"
                data-insight="mine"
                aria-controls="insightPanel"
                aria-pressed="false"
              >
                My workspace
              </button>
              <button
                type="button"
                className="chip"
                data-insight="stages"
                aria-controls="insightPanel"
                aria-pressed="false"
              >
                Bottlenecks
              </button>
              <button
                type="button"
                className="chip"
                data-insight="team"
                aria-controls="insightPanel"
                aria-pressed="false"
              >
                Workload
              </button>
            </div>
            <div id="insightPanel" hidden>
              <label id="myChoice" hidden>
                Viewing <select className="in" id="myPerson"></select>
              </label>
              <div id="insightBody"></div>
            </div>
          </section>
          <div id="boardReport"></div>
        </div>
        <div id="planPane" hidden>
          <Planner ref={planner} />
        </div>
        <div id="boardPane">
          <div id="picBar">
            <div className="boardQuick">
              <button
                className="chip"
                id="myTickets"
                aria-pressed={board?.mineOnly}
                onClick={view?.toggleMine}
              >
                {board?.mine ? 'Mine ' + counts?.mine : 'Mine'}
              </button>
              <button
                className="chip"
                id="blockedOnly"
                aria-pressed={board?.blockedOnly}
                onClick={view?.toggleBlocked}
              >
                {counts ? 'Blocked ' + counts.blocked : 'Blocked'}
              </button>
              <button
                className="chip"
                id="dueOnly"
                aria-pressed={board?.dueOnly}
                onClick={view?.toggleDue}
                title="Check-in due"
              >
                <span className="wideLabel">Check-in due</span>
                <span className="shortLabel">Due</span> <span id="dueCount">{counts?.due}</span>
              </button>
              <button
                className="chip"
                id="showFilters"
                aria-expanded="false"
                aria-controls="filterPanel"
              >
                Filters
              </button>
              <button
                className="chip"
                id="showMore"
                aria-expanded="false"
                aria-controls="morePanel"
              >
                More
              </button>
            </div>
            <div className="finder">
              <input
                className="in"
                type="search"
                id="findTicket"
                placeholder="Find on this board"
                aria-label="Find on this board by number or title"
              />
              <span id="matchCount" role="status"></span>
              <button className="btn" id="nextMatch" disabled hidden>
                Next match
              </button>
              <button className="lk" id="searchOutside" hidden>
                Search tickets and logs
              </button>
            </div>
            <div id="filterPanel" hidden>
              <label>
                Owner{' '}
                <input className="in" type="search" id="ownerQuery" placeholder="Search names" />
              </label>
              <select
                className="in"
                id="mobilePerson"
                aria-label="Filter tickets by person"
              ></select>
              <label>
                Stage{' '}
                <select
                  className="in"
                  id="stageFilter"
                  value={board?.stageFilter ?? ''}
                  onChange={(e) => view?.selectStage(e.target.value)}
                >
                  <option value="">All stages</option>
                  {stages.map(({ k }) => (
                    <option key={k} value={k}>
                      {k} ({board?.stageCounts.get(k) ?? 0})
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="chip"
                id="devOnly"
                aria-pressed={board?.devOnly}
                onClick={view?.toggleDev}
              >
                Dev stages only
              </button>
            </div>
            <div id="morePanel" hidden>
              <button className="btn" id="nextAttention">
                Next due or blocked
              </button>
              <button className="btn" id="copyT">
                Copy all for Sheets
              </button>
              <button className="btn" id="exportT">
                Export Excel
              </button>
              <div id="boardTools" hidden>
                <button type="button" id="bulkOpen" className="btn" aria-haspopup="dialog" hidden>
                  Bulk edit
                </button>
              </div>
            </div>
            <div className="viewChoices">
              <LaneNavigation container={container} view={view} />
              <button className="chip" id="layoutSwitch" onClick={view?.toggleLayout}>
                {view?.list ? 'Show board' : 'Show list'}
              </button>
              <button
                type="button"
                id="compactBoard"
                hidden={view?.list || !view?.quickEdit}
                className="chip"
                aria-pressed="false"
              >
                Compact
              </button>
            </div>
            <div id="filterSummary" hidden={!board?.filters.length}>
              <span>
                {board && board.filters.join(' · ') + ' · ' + board.rows.length + ' shown'}
              </span>{' '}
              <button className="lk" id="clearBoard" onClick={view?.clear}>
                Clear filters
              </button>
            </div>
            <button type="button" id="resumeTicket" className="lk" hidden>
              Resume new ticket
            </button>
          </div>
          <div id="bulkReport" className="localDraft" hidden>
            <span role="status"></span>
            <button type="button" className="lk" id="dismissBulk">
              Dismiss
            </button>
          </div>
          <div id="boardMessage" role="status"></div>
          <div
            className="board"
            id="ticketGrid"
            ref={container}
            tabIndex={-1}
            aria-label="Active tickets"
            role="region"
          >
            <TicketGrid view={view} />
          </div>
          <details className="closed" id="archivePanel">
            <summary id="closedSum">Closed</summary>
            <input
              className="in"
              type="search"
              id="archiveSearch"
              aria-label="Search archived tickets by number or title"
              placeholder="Search archive by number or title"
            />
            <span className="muted" role="status" id="archiveCount"></span>
            <div id="closedList"></div>
          </details>
        </div>
      </section>
    </>
  )
}
