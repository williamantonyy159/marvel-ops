import { createRef, StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { startApp } from '../app.js'
import { Header, Status, DailyControls } from './Shell'
import { Dialogs } from './Dialogs'
import { WorkLog } from './WorkLog'
import { Sprint } from './Sprint'
import { Activity, Pulse } from './Reports'
import type { GridHandle } from './TicketGrid'
import './styles.css'

const grid = createRef<GridHandle>()

function App() {
  return (
    <>
      <Header />
      <Status />
      <main>
        <div className="wrap">
          <DailyControls />
          <Sprint grid={grid} />
          <WorkLog />
          <Pulse />
          <Activity />
        </div>
      </main>
      <Dialogs />
    </>
  )
}

const container = document.getElementById('root')
if (!container) throw new Error('Missing application root')
const root = createRoot(container)
// The existing controller binds controls once and reads layout immediately after snapshots.
flushSync(() =>
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)
startApp((view) => {
  const update = grid.current
  if (!update) throw new Error('Sprint view is not mounted')
  flushSync(() => update(view))
})
