export function Header() {
  return (
    <>
      <header>
        <div className="wrap">
          <h1>Marvel ops</h1>
          <nav aria-label="Workspace">
            <a href="#board" data-v="board" id="tabBoard" hidden aria-label="Sprint board">
              <span className="wideLabel">Sprint board</span>
              <span className="shortLabel">Board</span>
            </a>
            <a href="#unplanned" data-v="unplanned" id="tabUnpl" hidden aria-label="Unplanned work">
              <span className="wideLabel">Unplanned work</span>
              <span className="shortLabel">Log</span>
            </a>
            <a href="#pulse" data-v="pulse" id="tabPulse" hidden>
              Pulse
            </a>
            <a href="#activity" data-v="activity" id="tabActivity" hidden>
              Activity
            </a>
            <a href="#access" data-v="access" id="tabAccess" hidden>
              Access
            </a>
          </nav>
          <span className="sp"></span>
          <button
            type="button"
            className="hbtn"
            id="opsButton"
            aria-label="Operations"
            aria-haspopup="dialog"
            hidden
          >
            <span className="wideLabel">Operations</span>
            <span className="shortLabel">Ops</span>
            <span id="opsCount"></span>
          </button>
          <a
            id="boardLink"
            href="#board"
            target="_blank"
            rel="noopener"
            hidden
            style={{ fontWeight: '500' }}
          >
            Open sprint board
          </a>
          <span id="conn">Connecting…</span>
          <button
            className="hbtn"
            id="globalButton"
            type="button"
            aria-haspopup="dialog"
            aria-label="Search tickets and logs"
            title="Search tickets and logs (Ctrl or Command + K)"
            hidden
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M13 13l5 5" />
            </svg>
            <span>Search</span>
          </button>
          <button
            type="button"
            id="shortcutButton"
            data-tip="Keyboard shortcuts"
            aria-label="Keyboard shortcuts"
            aria-haspopup="dialog"
            aria-controls="shortcutDialog"
            hidden
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="8.3" />
              <path d="M7.65 7.65a2.37 2.37 0 0 1 4.73.2c0 1.95-2.38 1.95-2.38 3.6M10 14h.01" />
            </svg>
          </button>
          <aside id="timerDock" hidden aria-label="Work timer">
            <span id="dockElapsed"></span>
            <button className="btn" id="dockToggle" type="button">
              Start timer
            </button>
            <button className="lk" id="dockReview" type="button" hidden>
              Review time
            </button>
          </aside>
          <button type="button" className="hbtn" id="signOutBtn" hidden title="Sign out">
            <span>Sign out</span>
            <svg
              aria-hidden="true"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
            >
              <path d="M10 3H4v18h6M9 12h12m-5-5 5 5-5 5" />
            </svg>
          </button>
        </div>
      </header>
    </>
  )
}
export function Status() {
  return (
    <>
      <div className="wrap" id="syncNotice" role="status" hidden>
        <span></span>{' '}
        <button className="lk" id="retrySync" hidden>
          Retry
        </button>
      </div>
      <section className="band">
        <div className="wrap">
          <div id="rangeBar" className="rbar" hidden></div>
          <div id="band">
            <div className="bhead">
              <b>–</b>
              <span>loading…</span>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
export function DailyControls() {
  return (
    <>
      <details id="checkIns" hidden>
        <summary id="checkInSummary"></summary>
        <div className="bar">
          <label>
            Remind me for <select className="in" id="remindFor"></select>
          </label>
          <button className="btn" id="snooze" type="button">
            Snooze today
          </button>
          <label id="desktopLabel">
            <input type="checkbox" id="desktopAlerts" /> Desktop alerts while open
          </label>
        </div>
        <p className="unote" id="reminderNote"></p>
        <div id="reminderRows"></div>
      </details>

      <details id="capacityPlan" className="panel" hidden>
        <summary id="capacityTitle" style={{ cursor: 'pointer', fontWeight: '600' }}></summary>
        <div className="capacityClip">
          <div className="capacityBody">
            <p className="unote" id="capacityNote"></p>
            <table className="tb">
              <thead>
                <tr>
                  <th>Person</th>
                  <th className="n">Leave</th>
                  <th className="n">Available</th>
                  <th className="n">Unplanned</th>
                </tr>
              </thead>
              <tbody id="capacityRows"></tbody>
            </table>
            <form
              id="leaveForm"
              className="bar"
              style={{ marginTop: '16px', alignItems: 'flex-end' }}
              hidden
            >
              <label>
                Person <select className="in" id="leavePerson" required></select>
              </label>
              <label>
                From <input className="in" id="leaveFrom" type="date" required />
              </label>
              <label>
                Through <input className="in" id="leaveTo" type="date" required />
              </label>
              <label>
                Leave per day{' '}
                <select className="in" id="leaveMinutes">
                  <option value="480">Full day</option>
                  <option value="240">Half day</option>
                  <option value="0">Clear leave</option>
                </select>
              </label>
              <button className="btn pri" id="saveLeave">
                Apply
              </button>
            </form>
            <p className="unote" id="leaveHint" aria-live="polite"></p>
            <div role="status">
              <span id="leaveResult"></span>{' '}
              <button type="button" className="lk" id="showLeaveDates" hidden>
                Show these dates
              </button>
            </div>
            <div id="leaveList"></div>
          </div>
        </div>
      </details>
    </>
  )
}
