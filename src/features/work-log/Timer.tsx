import { createRef, useState, useImperativeHandle } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { byId } from '../../shared/elements'
import type { TimerView } from './stopwatch'
const handle = createRef<(view: TimerView | null) => void>()
export function renderTimer(view: TimerView | null) {
  const update = handle.current
  if (!update) throw Error('Timer is not mounted')
  flushSync(() => update(view))
}
export function Timer() {
  const [view, setView] = useState<TimerView | null>(null)
  useImperativeHandle(handle, () => setView, [])
  const active = !!view && (view.running || view.minutes > 0)
  const label = active ? view?.label : 'Start timer'
  return (
    <>
      <span id="elapsed" role="timer">
        {view?.elapsed ?? '00:00:00'}
      </span>
      <button type="button" className="btn" id="clockToggle" onClick={view?.toggle}>
        {view?.label ?? 'Start'}
      </button>
      <button
        type="button"
        className="btn"
        id="clockUse"
        hidden={!active || view?.running}
        disabled={view?.disabled}
        onClick={view?.useTime}
      >
        Use {view?.minutes ?? 0} min
      </button>
      <button type="button" className="lk" id="clockReset" hidden={!active} onClick={view?.reset}>
        Reset
      </button>
      <span id="clockNotice" className="muted" role="status">
        {view?.notice}
      </span>
      {view &&
        createPortal(
          <>
            <span id="dockElapsed">{active ? view.elapsed : ''}</span>
            <button
              className="btn"
              id="dockToggle"
              type="button"
              title={label}
              onClick={view.toggle}
            >
              {label}
            </button>
            <button
              className="lk"
              id="dockReview"
              type="button"
              hidden={!active}
              onClick={view.review}
            >
              Review time
            </button>
          </>,
          byId('timerDock'),
        )}
    </>
  )
}
