export function Pulse() {
  return (
    <>
      <section className="view" id="v-pulse" hidden>
        <section id="sprintReport" className="panel" hidden>
          <div className="bar">
            <h2>Sprint performance</h2>
            <span className="sp"></span>
            <div className="seg" id="trendPeriod" hidden>
              <button type="button" id="trendWeek" aria-pressed="true">
                Weekly
              </button>
              <button type="button" id="trendMonth" aria-pressed="false">
                Monthly
              </button>
            </div>
            <button className="btn" id="loadSprint" type="button">
              Load report
            </button>
          </div>
          <p className="lead" id="sprintStatus" role="status"></p>
          <div id="sprintData"></div>
        </section>
        <div className="pg" id="pgrid"></div>
      </section>
    </>
  )
}
export function Activity() {
  return (
    <>
      <section className="view activity" id="v-activity" hidden>
        <div className="bar">
          <input
            className="in"
            type="search"
            id="activityFind"
            placeholder="Search loaded activity by person, ticket or log"
            aria-label="Search loaded activity"
          />
          <select className="in" id="activityKind" aria-label="Work type">
            <option value="">All work</option>
            <option value="tickets">Sprint board</option>
            <option value="unplanned">Unplanned work</option>
          </select>
          <select className="in" id="activityAction" aria-label="Action">
            <option value="">All actions</option>
            <option>Added</option>
            <option>Edited</option>
            <option>Deleted</option>
            <option>Restored</option>
            <option>Undone</option>
          </select>
          <button className="btn" id="activityRefresh">
            Refresh
          </button>
        </div>
        <p className="muted" role="status" id="activityCount"></p>
        <div id="activityRows"></div>
        <button className="btn" id="activityMore" hidden>
          Load older activity
        </button>
      </section>
    </>
  )
}
