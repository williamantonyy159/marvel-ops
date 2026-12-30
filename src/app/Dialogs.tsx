import { BulkList } from '../features/sprint-board/BulkList'
import { SearchResults } from '../features/workspace/SearchResults'
import { TicketEditor } from '@/features/sprint-board/TicketEditor'
import type { TicketActions } from '@/features/sprint-board/editor'
export function Dialogs({ editor }: { editor: React.RefObject<TicketActions | null> }) {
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
          <BulkList />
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
          <SearchResults />
        </form>
      </dialog>
      <TicketEditor actions={editor} />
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
