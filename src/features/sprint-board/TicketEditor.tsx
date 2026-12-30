import type { TicketActions } from './editor'
import { stages, archive } from './board'
const quick = [
  'SIT: On Progress',
  'UAT: fixing findings',
  'Waiting for user feedback',
  'Waiting sign off',
  'Deploy request submitted',
]
export function TicketEditor({ actions }: { actions: React.RefObject<TicketActions | null> }) {
  return (
    <dialog id="tdlg" aria-labelledby="tHead">
      <form id="tform" method="dialog">
        <h2>
          <span id="tHead">Ticket</span>{' '}
          <a id="tLink" target="_blank" rel="noopener" hidden>
            Open in Redmine
          </a>
          <button
            id="closeTicketPanel"
            onClick={() => actions.current?.close()}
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
            <select id="ticketTemplate" onChange={() => actions.current?.template()} className="in">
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
              <select className="in" id="t_status">
                {stages.map((s) => (
                  <option key={s.k} value={s.k}>
                    {s.k}
                  </option>
                ))}
                <optgroup label="Archive">
                  {archive.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </optgroup>
              </select>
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
            <div className="qup" id="qup" style={{ marginTop: '6px' }}>
              {quick.map((q) => (
                <button key={q} type="button" onClick={() => actions.current?.quick(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
          <label className="sw">
            <input type="checkbox" id="t_blocked" onChange={() => actions.current?.blocked()} />{' '}
            Blocked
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
          <button
            className="btn pri"
            id="tSave"
            onClick={() => actions.current?.save()}
            type="button"
          >
            Save check-in
          </button>
          <button
            className="btn ghost"
            type="button"
            id="tCancel"
            onClick={() => actions.current?.close()}
          >
            Cancel
          </button>
          <span className="sp"></span>
          <button
            className="btn danger"
            type="button"
            id="tDel"
            onClick={() => actions.current?.remove()}
          >
            Delete
          </button>
        </div>
      </form>
    </dialog>
  )
}
