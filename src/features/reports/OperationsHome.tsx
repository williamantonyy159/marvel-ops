interface HomeProps {
  board: boolean
  log: boolean
  pulse: boolean
  reviewer: boolean
  edit: boolean
  logEdit: boolean
  automatic: boolean
  idle: number
  onIdle: (minutes: number) => void
  onAutomatic: (enabled: boolean) => void
}
function action(id: string, label: string) {
  return (
    <button type="button" className="btn" id={id}>
      {label}
    </button>
  )
}
export function OperationsHome({
  board,
  log,
  pulse,
  reviewer,
  logEdit,
  edit,
  automatic,
  idle,
  onIdle,
  onAutomatic,
}: HomeProps) {
  const canReport = board && log && pulse
  return (
    <>
      <div className="opsLine">
        {board && (
          <>
            {action('personal', 'My workspace')}
            {action('brief', 'Morning briefing')}
            {action('standup', 'Daily stand-up')}
            {action('risks', 'Risk & SLA')}
          </>
        )}
        {canReport && (
          <>
            {action('weekly', 'Weekly report')}
            {action('sprintsOps', 'Sprint review')}
            {reviewer && action('monthlyOps', 'Monthly report')}
          </>
        )}
        {board && reviewer && action('storageOps', 'Usage & retention')}
        {logEdit && action('changeLogs', 'Bulk edit work logs')}
        {board && edit && action('syncRM', 'Redmine import')}
      </div>
      {board && (
        <>
          <h3>Mentions</h3>
          <div id="mentionList" />
          {action('readInbox', 'Mark all read')}
          <h3>Saved board filters</h3>
          <div className="opsLine">
            <input
              className="in"
              id="viewName"
              aria-label="Filter name"
              maxLength={60}
              placeholder="Filter name"
            />
            {action('saveView', 'Save current filters')}
          </div>
          <div id="savedViews" />
          <h3>Automatic briefings</h3>
          <label>
            <input
              type="checkbox"
              id="autoBrief"
              defaultChecked={automatic}
              onChange={(e) => onAutomatic(e.currentTarget.checked)}
            />{' '}
            Prepare briefings and stand-ups
            {canReport ? ', Friday reports and closing-day sprint reviews' : ''} while this tab is
            visible.
          </label>
          <div id="briefReady" />
        </>
      )}
      <h3>Session</h3>
      <label>
        Sign out after inactivity{' '}
        <select
          className="in"
          id="idleTime"
          defaultValue={idle}
          onChange={(e) => onIdle(Number(e.currentTarget.value))}
        >
          {[0, 15, 30, 60, 120].map((m) => (
            <option key={m} value={m}>
              {m ? m + ' min' : 'Off'}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">This device only. Check the email sign-in form to reset a password.</p>
    </>
  )
}
