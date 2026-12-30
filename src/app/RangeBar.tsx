export const PRESETS = [
  ['week', 'This week'],
  ['lastweek', 'Last week'],
  ['month', 'This month'],
  ['30d', 'Last 30 days'],
  ['all', 'All time'],
] as const
export function RangeBar() {
  return (
    <div id="rangeBar" className="rbar" hidden>
      <div className="seg" role="group" aria-label="Date presets">
        {PRESETS.map(([k, l]) => (
          <button type="button" key={k} data-preset={k}>
            {l}
          </button>
        ))}
      </div>
      <select className="in" id="quickPeriod" aria-label="Reporting period">
        <option value="">Custom dates</option>
        {PRESETS.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      <div className="periodNav" role="group" aria-label="Period navigation">
        <button type="button" id="prevPeriod" />
        <button type="button" id="chooseDates" aria-expanded="false" aria-controls="rangeEditor">
          <span id="periodLabel" aria-live="polite" aria-atomic="true" />
        </button>
        <button type="button" id="nextPeriod" />
      </div>
      <span className="sp" />
      <button className="btn" type="button" id="copySum">
        Copy summary
      </button>
      <button className="btn" type="button" id="copyManagement" hidden>
        Copy management summary
      </button>
      <span id="pulseRefresh" role="status" hidden />
      <form id="rangeEditor" hidden>
        <label>
          From <input type="date" className="rfrom" required min="1000-01-01" max="9999-12-31" />
        </label>
        <label>
          To <input type="date" className="rto" required min="1000-01-01" max="9999-12-31" />
        </label>
        <button type="submit" className="btn pri">
          Apply dates
        </button>
        <button type="button" className="btn" id="cancelDates">
          Cancel
        </button>
      </form>
    </div>
  )
}
