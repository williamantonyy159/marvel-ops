import type { GridHandle } from './src/features/sprint-board/TicketGrid'

// Boundary to the existing Firebase session and editor controllers.
export function startApp(
  renderGrid: GridHandle,
  renderAuth: import('./src/features/auth/Authentication').AuthHandle,
  renderRows: import('./src/features/sprint-board/PlannerPanel').PlannerHandle,
  editor: import('react').RefObject<
    import('./src/features/sprint-board/editor').TicketActions | null
  >,
): void
