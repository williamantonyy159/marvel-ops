import { ActivityRows } from './ActivityRows'
import { SprintPerformance } from './SprintPerformance'
import { PulseGrid } from './PulseGrid'
export function Pulse() {
  return (
    <>
      <section className="view" id="v-pulse" hidden>
        <SprintPerformance />
        <PulseGrid />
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
        <ActivityRows />
        <button className="btn" id="activityMore" hidden>
          Load older activity
        </button>
      </section>
    </>
  )
}
