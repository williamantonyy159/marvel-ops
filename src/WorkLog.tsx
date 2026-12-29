export function WorkLog() {
  return (
    <>
      <section className="view" id="v-unplanned" hidden>
        <div id="unplLocked" className="locked" hidden>
          <h2>Unplanned work access required</h2>
          <p className="muted">
            You don't have access to the unplanned work log. Ask William to share this page with you.
          </p>
        </div>
        <div id="workClock" hidden>
          <strong>Work timer</strong>
          <span id="elapsed" role="timer">
            00:00:00
          </span>
          <button type="button" className="btn" id="clockToggle">
            Start
          </button>
          <button type="button" className="btn" id="clockUse" hidden>
            Use time
          </button>
          <button type="button" className="lk" id="clockReset" hidden>
            Reset
          </button>
          <span id="clockNotice" className="muted" role="status"></span>
          <button type="button" id="resumeLog" className="lk" hidden>
            Resume new entry
          </button>
        </div>
        <div className="ugrid" id="unplBody">
          <form className="composer" id="logf" autoComplete="off" noValidate>
            <div className="formTitle">
              <h2 id="cTitle">Log work</h2>
              <button
                type="button"
                id="foldLog"
                className="btn"
                title="Collapse form and keep changes"
                aria-label="Collapse form and keep changes"
              >
                −
              </button>
            </div>
            <div className="muted" id="cSub"></div>
            <div id="logDraft" className="localDraft" hidden></div>
            <div style={{ marginTop: '16px' }}>
              <div className="descHeader">
                <label className="lab" htmlFor="l_desc">
                  Description
                </label>
                <button type="button" className="lk" id="duplicateLog" hidden>
                  Duplicate previous
                </button>
              </div>
              <input
                className="in big"
                id="l_desc"
                maxLength={10000}
                placeholder="Describe the request"
                aria-describedby="e_desc"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded="false"
                aria-controls="descOptions"
                autoComplete="off"
              />
              <div id="descOptions" role="listbox" aria-label="Past descriptions" hidden></div>
              <p className="err" id="e_desc" hidden>
                Say what the request was.
              </p>
            </div>
            <button type="button" className="lk" hidden id="useEstimate"></button>
            <details id="recentTemplates" hidden>
              <summary>Recent templates</summary>
              <p className="muted">
                Reuse the description, requester and work type. Enter time separately.
              </p>
              <div id="templateRows"></div>
            </details>
            <button type="button" id="moreHistory" className="lk" hidden>
              Load older suggestions
            </button>
            <fieldset className="fs">
              <legend>Handled by</legend>
              <div className="chips" id="byChips"></div>
              <p className="err" id="e_by" hidden>
                Choose who handled it.
              </p>
              <label id="rememberByLabel" className="muted" hidden>
                <input type="checkbox" id="rememberBy" /> Use as default on this device
              </label>
            </fieldset>
            <fieldset className="fs">
              <legend>Work type</legend>
              <div className="chips" id="typeChips"></div>
              <p className="err" id="e_type" hidden>
                Choose the kind of work.
              </p>
            </fieldset>
            <fieldset className="fs">
              <legend>Time worked</legend>
              <div className="chips" id="minChips"></div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px' }}>
                <label htmlFor="l_minc">Custom minutes</label>
                <input
                  className="in"
                  id="l_minc"
                  max="525600"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  placeholder="e.g. 25"
                  style={{ maxWidth: '108px' }}
                />
                <span className="muted" id="minRead"></span>
              </div>
              <p className="err" id="e_min" hidden>
                Choose or type how long it took.
              </p>
            </fieldset>
            <div className="row2">
              <div>
                <label className="lab" htmlFor="l_ticket">
                  Redmine ticket #
                </label>
                <input
                  className="in"
                  id="l_ticket"
                  maxLength={32}
                  inputMode="numeric"
                  placeholder="46643"
                />
              </div>
              <div>
                <label className="lab" htmlFor="l_req">
                  Requested by
                </label>
                <input className="in" id="l_req" maxLength={250} list="reqList" placeholder="Name" />
                <datalist id="reqList"></datalist>
              </div>
              <div>
                <label className="lab" htmlFor="l_time">
                  Request time
                </label>
                <input className="in" id="l_time" type="time" />
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                gap: '20px',
                flexWrap: 'wrap',
                marginTop: '12px',
                alignItems: 'center',
              }}
            >
              <label className="sw">
                <input type="checkbox" id="l_urg" /> Urgent
              </label>
              <div className="chips" id="stChips"></div>
            </div>
            <details id="more">
              <summary>More details</summary>
              <div className="row2">
                <div>
                  <label className="lab" htmlFor="l_date">
                    Date
                  </label>
                  <input className="in" id="l_date" type="date" />
                </div>
                <div>
                  <label className="lab" htmlFor="l_delayed">
                    Delayed ticket #
                  </label>
                  <input
                    className="in"
                    id="l_delayed"
                    maxLength={32}
                    inputMode="numeric"
                    placeholder="39444"
                  />
                </div>
                <div>
                  <label className="lab" htmlFor="l_sp">
                    Story points
                  </label>
                  <input className="in" id="l_sp" max="100000" type="number" step="0.5" min="0" />
                </div>
                <div>
                  <label className="lab" htmlFor="l_fix">
                    Could an app fix remove it?
                  </label>
                  <select className="in" id="l_fix">
                    <option value="">Not sure yet</option>
                    <option>Yes</option>
                    <option>No</option>
                    <option>Maybe</option>
                  </select>
                </div>
              </div>
              <div style={{ marginTop: '12px' }}>
                <label className="lab" htmlFor="l_notes">
                  Root cause / notes
                </label>
                <textarea className="in" id="l_notes" maxLength={10000}></textarea>
              </div>
            </details>
            <div id="logConflict" className="editConflict" role="alert" hidden>
              <span></span>{' '}
              <button type="button" className="lk">
                Load latest
              </button>
            </div>
            <div className="acts">
              <button className="btn pri big" type="submit" id="logBtn">
                Save entry
              </button>
              <button className="btn ghost" type="button" id="cancelEdit" hidden>
                Cancel edit
              </button>
              <span className="sp"></span>
              <button className="btn danger" type="button" id="delLog" hidden>
                Delete
              </button>
            </div>
          </form>
          <div>
            <div className="logTools">
              <h2 id="logHead" tabIndex={-1}>
                Work log
              </h2>
              <button className="btn" type="button" id="copyLog" title="Copy every entry for Sheets">
                Copy all
              </button>
              <button className="btn" type="button" id="exportLog">
                Export Excel
              </button>
              <button
                className="btn pri"
                type="button"
                id="openLog"
                aria-expanded="false"
                aria-controls="logf"
              >
                Log work
              </button>
            </div>
            <div className="lbar">
              <button
                id="logOptions"
                type="button"
                className="btn"
                aria-controls="l_fby l_fty l_fst copyLog exportLog"
                aria-expanded="false"
              >
                Filters &amp; export
              </button>
              <input
                className="in"
                id="l_q"
                type="search"
                aria-label="Search the log"
                placeholder="Search"
                title="Search requests, tickets, requesters or notes"
              />
              <select className="in" id="l_fby" aria-label="Handled by">
                <option value="">Everyone</option>
              </select>
              <select className="in" id="l_fty" aria-label="Kind of work">
                <option value="">All kinds</option>
              </select>
              <select className="in" id="l_fst" aria-label="Show">
                <option value="">All entries</option>
                <option value="open">In progress</option>
                <option value="urgent">Urgent</option>
                <option value="long">Not counted</option>
                <option value="nofix">App fix not answered</option>
              </select>
            </div>
            <div id="drillBox"></div>
            <div className="lsum">
              <span id="logSum" role="status"></span>
              <button className="btn ghost" type="button" id="clearF" hidden>
                Clear filters
              </button>
            </div>
            <div id="logList"></div>
            <div id="logMore" className="more"></div>
          </div>
        </div>
      </section>
    </>
  )
}
