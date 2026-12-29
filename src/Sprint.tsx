import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import { stages } from './board'
import { LaneNavigation } from './LaneNavigation'
import { TicketGrid, type GridHandle, type GridProps } from './TicketGrid'

export function Sprint({ grid }: { grid: Ref<GridHandle> }) {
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
          <details id="planner" hidden>
            <summary>Sprint planner</summary>
            <div className="planTop">
              <select className="in" id="planSelect" aria-label="Choose sprint"></select>
              <button type="button" className="btn" id="planReload">
                Refresh
              </button>
              <button type="button" className="btn" id="planNew" hidden>
                New sprint
              </button>
            </div>
            <p id="planStatus" role="status"></p>
            <form id="forecastScenario" hidden></form>
            <form id="planForm" hidden>
              <fieldset id="planFields">
                <legend>Sprint commitment</legend>
                <div className="planDates">
                  <label>
                    Name
                    <input className="in" id="planName" maxLength={100} required />
                  </label>
                  <label>
                    Start
                    <input
                      className="in"
                      type="date"
                      id="planStart"
                      min="1000-01-01"
                      max="9999-12-31"
                      required
                    />
                  </label>
                  <label>
                    End
                    <input
                      className="in"
                      type="date"
                      id="planEnd"
                      min="1000-01-01"
                      max="9999-12-31"
                      required
                    />
                  </label>
                </div>
                <label>
                  Goal
                  <input
                    className="in"
                    id="planGoal"
                    maxLength={500}
                    placeholder="What should this sprint deliver?"
                  />
                </label>
                <div className="planTop" id="planAddBar" hidden>
                  <select className="in" id="planPick" aria-label="Active ticket to commit"></select>
                  <button type="button" className="btn" id="planAdd">
                    Add ticket
                  </button>
                </div>
                <p id="scopeEmpty">No tickets committed.</p>
                <div className="planScroll">
                  <table className="tb" aria-label="Sprint hours by ticket">
                    <thead>
                      <tr>
                        <th>Ticket</th>
                        <th>Estimate (h)</th>
                        <th>Actual (h)</th>
                        <th className="n">Difference (h)</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody id="planRows"></tbody>
                  </table>
                </div>
                <p className="muted">
                  Enter cumulative planned-work hours. Leave actuals blank until reported. Hours are
                  stored to the nearest minute.
                </p>
              </fieldset>
              <p className="muted">
                The first save preserves the commitment for Sprint review. Older plans keep the scope
                from before their next edit.
              </p>
              <button className="btn pri" id="planSave" type="submit">
                Save sprint
              </button>
              <div id="planSummary" className="sprintMetrics"></div>
              <div id="planProgress"></div>
              <div className="planReports">
                <section>
                  <h3>Burndown</h3>
                  <p className="muted">Reconstructed from current scope and stage dates.</p>
                  <div id="planChart"></div>
                </section>
                <section id="planForecast" hidden>
                  <h3>Capacity forecast</h3>
                  <label>
                    Unplanned reserve for this sprint (hours)
                    <input
                      className="in"
                      id="planReserve"
                      form="forecastScenario"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Use recent average"
                    />
                  </label>
                  <small>Preview only. Clear to return to the recent average.</small>
                  <div id="planCapacity" role="status"></div>
                </section>
              </div>
            </form>
          </details>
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
              <button className="chip" id="showMore" aria-expanded="false" aria-controls="morePanel">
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
                Owner <input className="in" type="search" id="ownerQuery" placeholder="Search names" />
              </label>
              <select className="in" id="mobilePerson" aria-label="Filter tickets by person"></select>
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
              <span>{board && board.filters.join(' · ') + ' · ' + board.rows.length + ' shown'}</span>{' '}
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
