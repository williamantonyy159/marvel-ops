import { createRef } from 'react'
import { Header, Status, DailyControls } from '@/app/Shell'
import { Dialogs } from '@/app/Dialogs'
import { WorkLog } from '@/features/work-log/WorkLog'
import { Sprint } from '@/features/sprint-board/Sprint'
import { Activity, Pulse } from '@/features/reports/Reports'
import type { GridHandle } from '@/features/sprint-board/TicketGrid'

import type { AuthHandle } from '@/features/auth/Authentication'

import type { PlannerHandle } from '@/features/sprint-board/PlannerPanel'
import type { TicketActions } from '@/features/sprint-board/editor'
export const planner = createRef<PlannerHandle>()
export const editor = createRef<TicketActions>()
export const auth = createRef<AuthHandle>()
export const grid = createRef<GridHandle>()

export function App() {
  return (
    <>
      <Header />
      <Status authRef={auth} />
      <main>
        <div className="wrap">
          <DailyControls />
          <Sprint grid={grid} planner={planner} />
          <WorkLog />
          <Pulse />
          <Activity />
        </div>
      </main>
      <Dialogs editor={editor} />
    </>
  )
}
