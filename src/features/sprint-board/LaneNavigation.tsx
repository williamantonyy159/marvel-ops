import { useLayoutEffect, useState, type RefObject } from 'react'
import type { GridProps } from './TicketGrid'

interface LaneState {
  before: number
  after: number
  start: boolean
  end: boolean
}

function measure(grid: HTMLElement): LaneState | null {
  const frame = grid.getBoundingClientRect()
  if (!frame.width || grid.scrollWidth <= grid.clientWidth + 1) return null

  let before = 0
  let after = 0
  for (const col of grid.children) {
    const box = col.getBoundingClientRect()
    const count = Number(col.getAttribute('data-count'))
    if (box.left < frame.left - 1) before += count
    else if (box.right > frame.right + 1) after += count
  }
  return {
    before,
    after,
    start: grid.scrollLeft < 1,
    end: grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 1,
  }
}

function move(grid: HTMLElement | null, direction: 1 | -1) {
  const first = grid?.firstElementChild
  const next = first?.nextElementSibling
  if (!grid || !(first instanceof HTMLElement) || !(next instanceof HTMLElement)) return
  const step = next.offsetLeft - first.offsetLeft
  if (step > 0)
    grid.scrollLeft += direction * step * Math.max(1, Math.floor(grid.clientWidth / step) - 1)
}

interface Props {
  container: RefObject<HTMLDivElement | null>
  view: GridProps | null
}

export function LaneNavigation({ container, view }: Props) {
  const [lanes, setLanes] = useState<LaneState | null>(null)
  useLayoutEffect(() => {
    const grid = container.current
    if (!grid || !view || view.list) {
      setLanes(null)
      return
    }
    const update = () => setLanes(measure(grid))
    const observer = window.ResizeObserver && new ResizeObserver(update)
    observer?.observe(grid)
    grid.addEventListener('scroll', update)
    update()
    return () => {
      grid.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [container, view])

  const label = (count: number, direction: string) =>
    count + (count === 1 ? ' ticket' : ' tickets') + ' off screen to the ' + direction
  const left = label(lanes?.before ?? 0, 'left')
  const right = label(lanes?.after ?? 0, 'right')
  return (
    <div id="laneNav" hidden={!lanes}>
      <button
        className="chip"
        id="lanePrev"
        aria-controls="ticketGrid"
        disabled={lanes?.start}
        title={left}
        aria-label={'Scroll left · ' + left}
        onClick={() => move(container.current, -1)}
      >
        ← <span>{lanes?.before}</span>
      </button>
      <button
        className="chip"
        id="laneNext"
        aria-controls="ticketGrid"
        disabled={lanes?.end}
        title={right}
        aria-label={'Scroll right · ' + right}
        onClick={() => move(container.current, 1)}
      >
        <span>{lanes?.after}</span> →
      </button>
    </div>
  )
}
