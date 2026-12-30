import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { startApp } from '@/app/controller'
import { App, auth, grid, planner, editor } from '@/app/App'
import '@/styles/styles.css'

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
startApp(
  (view) => {
    const update = grid.current
    if (!update) throw new Error('Sprint view is not mounted')
    flushSync(() => update(view))
  },
  (view) => {
    const update = auth.current
    if (!update) throw new Error('Authentication is not mounted')
    flushSync(() => update(view))
  },
  (view) => {
    const update = planner.current
    if (!update) throw Error('Planner is not mounted')
    flushSync(() => update(view))
  },
  editor,
)
