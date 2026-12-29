export function Dialogs() {
  return (
    <>
      <dialog id="shortcutDialog" closedby="any" aria-labelledby="shortcutHeading">
        <div className="formTitle">
          <h2 id="shortcutHeading">Keyboard shortcuts</h2>
          <button
            id="closeKeys"
            className="btn ghost"
            type="button"
            aria-label="Close shortcuts"
            autoFocus
          >
            ×
          </button>
        </div>
        <div id="keyList"></div>
        <label>
          <input id="singleKeys" type="checkbox" />
          Enable single-key shortcuts on this device
        </label>
      </dialog>
      <dialog id="memberDialog" aria-labelledby="memberHeading" closedby="any">
        <form id="memberForm">
          <h2 id="memberHeading">Add member</h2>
          <label>
            Display name
            <input className="in" required maxLength={60} id="memberName" autoComplete="off" />
          </label>
          <div className="row2">
            <label>
              Team
              <select className="in" id="memberTeam">
                <option>Internal</option>
                <option>Outsource</option>
              </select>
            </label>
            <label>
              Hours per day
              <input
                className="in"
                required
                type="number"
                id="memberHours"
                min="0.5"
                max="24"
                step="0.5"
              />
            </label>
          </div>
          <label>
            Effective from
            <input className="in" type="date" required id="memberStart" />
          </label>
          <label>
            <input type="checkbox" id="memberActive" /> Active for new assignments
          </label>
          <p className="unote">
            Only active Internal members count toward team capacity. Sign-in access stays separate.
          </p>
          <details>
            <summary>Change history</summary>
            <div id="memberHistory"></div>
          </details>
          <div role="alert" id="memberError"></div>
          <div className="acts">
            <button className="btn pri" id="memberSave">
              Save member
            </button>
            <button className="btn" type="button" id="memberCancel">
              Cancel
            </button>
          </div>
        </form>
      </dialog>
      <dialog id="bulkDialog" aria-labelledby="bulkTitle">
        <form id="bulkForm">
          <div className="formTitle">
            <h2 id="bulkTitle">Bulk edit tickets</h2>
            <button type="button" className="btn ghost" id="bulkClose">
              Close
            </button>
          </div>
          <label className="bulkAll">
            <input type="checkbox" id="bulkAll" /> Select all visible tickets{' '}
            <span id="bulkCount"></span>
          </label>
          <div id="bulkList"></div>
          <div className="row2">
            <label>
              Assign to<select className="in" id="bulkOwner"></select>
            </label>
            <label>
              Move to<select className="in" id="bulkStage"></select>
            </label>
          </div>
          <div id="quickBlock" hidden>
            <label>
              Blocker
              <select className="in" id="blockAction">
                <option value="">Keep current</option>
                <option value="block">Mark blocked</option>
                <option value="clear">Clear blocker</option>
              </select>
            </label>
            <label id="reasonField" hidden>
              Reason
              <input className="in" id="blockReason" maxLength={10000} />
            </label>
          </div>
          <label>
            Append to latest update
            <input className="in" id="bulkNote" maxLength={10000} placeholder="Optional note" />
          </label>
          <div id="bulkResult" role="status"></div>
          <button type="submit" className="btn pri" id="bulkApply" disabled>
            Apply changes
          </button>
        </form>
      </dialog>
      <dialog id="globalSearch" aria-labelledby="globalTitle">
        <form id="globalForm">
          <div className="formTitle">
            <h2 id="globalTitle">Search tickets and logs</h2>
            <button type="button" className="btn ghost" id="globalClose">
              Close
            </button>
          </div>
          <div className="globalLine">
            <input
              type="search"
              className="in"
              id="globalQuery"
              placeholder="Number, title, name or keyword"
              aria-label="Search terms"
              autoFocus
            />
            <button type="submit" className="btn pri" id="globalGo">
              Search
            </button>
          </div>
          <select className="in" id="globalScope" aria-label="Search in"></select>
          <details id="searchOptions">
            <summary>Filters &amp; saved searches</summary>
            <label>
              Owner or handler<select id="searchPerson" className="in"></select>
            </label>
            <label>
              Ticket stage or log status<select id="searchStatus" className="in"></select>
            </label>
            <button id="saveSearch" className="lk" type="button">
              Save search on this device
            </button>
            <div id="searchHistory"></div>
          </details>
          <div className="muted" role="status" id="globalStatus"></div>
          <div id="globalResults"></div>
        </form>
      </dialog>
      <dialog id="tdlg" aria-labelledby="tHead">
        <form id="tform" method="dialog">
          <h2>
            <span id="tHead">Ticket</span>{' '}
            <a id="tLink" target="_blank" rel="noopener" hidden>
              Open in Redmine
            </a>
            <button
              id="closeTicketPanel"
              type="button"
              className="btn ghost"
              aria-label="Close ticket panel"
            >
              Close
            </button>
          </h2>
          <div id="ticketDraft" className="localDraft" hidden></div>
          <div className="opsLine">
            <button type="button" className="btn" id="teamTicket" aria-haspopup="dialog" hidden>
              Discussion &amp; tasks
            </button>
            <span id="editingNotice" role="status"></span>
            <span id="duplicateTitle" role="status"></span>
          </div>
          <div id="ticketRead" hidden></div>
          <div id="ticketFields">
            <label id="templateLabel" hidden className="lab">
              Start from a template
              <select id="ticketTemplate" className="in">
                <option value="">Blank ticket</option>
                <option value="dev">Development</option>
                <option value="incident">Production incident</option>
                <option value="bug">Bug fix</option>
              </select>
            </label>
            <div className="row2" style={{ margin: '0' }}>
              <div>
                <label className="lab" htmlFor="t_no">
                  Ticket #
                </label>
                <input className="in" id="t_no" maxLength={32} inputMode="numeric" />
              </div>
              <div>
                <label className="lab" htmlFor="t_status">
                  Stage
                </label>
                <select className="in" id="t_status"></select>
              </div>
            </div>
            <div>
              <label className="lab" htmlFor="t_title">
                Title
              </label>
              <input className="in" id="t_title" maxLength={500} />
            </div>
            <fieldset className="fs" style={{ margin: '0' }}>
              <legend>PIC</legend>
              <div className="chips" id="tPic"></div>
            </fieldset>
            <div>
              <label className="lab" htmlFor="t_update">
                Check-in: latest update / today's plan
              </label>
              <textarea className="in" id="t_update" maxLength={10000}></textarea>
              <div className="qup" id="qup" style={{ marginTop: '6px' }}></div>
            </div>
            <label className="sw">
              <input type="checkbox" id="t_blocked" /> Blocked
            </label>
            <div id="kWrap">
              <label className="lab" htmlFor="t_kendala">
                Kendala (what's blocking it)
              </label>
              <input className="in" id="t_kendala" maxLength={10000} />
            </div>
          </div>
          <details id="timeline" hidden>
            <summary>Ticket timeline</summary>
            <div id="timelineRows"></div>
          </details>
          <div id="ticketConflict" className="editConflict" role="alert" hidden>
            <span></span>{' '}
            <button type="button" className="lk">
              Load latest
            </button>
          </div>
          <div className="muted" id="tMeta" style={{ fontSize: '13px' }}></div>
          <div className="acts" style={{ margin: '0' }}>
            <button className="btn pri" id="tSave" type="button">
              Save check-in
            </button>
            <button className="btn ghost" type="button" id="tCancel">
              Cancel
            </button>
            <span className="sp"></span>
            <button className="btn danger" type="button" id="tDel">
              Delete
            </button>
          </div>
        </form>
      </dialog>
      <div id="undoTray" role="status" aria-live="polite" aria-relevant="additions"></div>
      <div className="toast" id="toast" role="status"></div>
      <div id="tip" hidden></div>
      <dialog id="opsDialog" aria-labelledby="opsTitle">
        <div className="opsLine">
          <h2 id="opsTitle">Operations</h2>
          <button className="btn" type="button" id="opsClose">
            Close
          </button>
        </div>
        <div id="opsStatus" role="status"></div>
        <div id="opsBody"></div>
      </dialog>
    </>
  )
}
