import { byId as $, field, button } from '../../shared/elements'
import { read, write, parseClock, type Clock } from '../../shared/workStorage.mts'
import type { createDrafts, DraftOptions } from '../../shared/drafts'
interface Options {
  state: () => ReturnType<DraftOptions['state']> & { view: string }
  openForm: DraftOptions['openForm']
  getMin: () => number
  render: (view: TimerView | null) => void
  drafts: ReturnType<typeof createDrafts>
}
export interface TimerView {
  elapsed: string
  label: string
  running: boolean
  minutes: number
  disabled: boolean
  notice: string
  toggle: () => void
  reset: () => void
  useTime: () => void
  review: () => void
}
export function createTimer({ state, openForm, getMin, render, drafts }: Options) {
  let clock: Clock | null = null,
    tick: ReturnType<typeof setInterval> | undefined
  let key = '',
    failed = false
  const elapsed = (value: Clock) =>
    value.ms + (value.start === null ? 0 : Math.max(0, Date.now() - value.start))
  function drawClock(message?: string) {
    if (!clock) return
    const seconds = Math.floor(elapsed(clock) / 1000),
      running = clock.start !== null
    const active = running || clock.ms > 0
    const inline =
      state().view === 'unplanned' &&
      ($('logf').classList.contains('open') || active || !$('resumeLog').hidden)
    $('timerDock').hidden = !state().log || inline
    render({
      elapsed: [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map((n) => String(n).padStart(2, '0'))
        .join(':'),
      label: running ? 'Pause' : clock.ms ? 'Resume' : 'Start',
      running,
      minutes: Math.ceil(clock.ms / 60000),
      disabled: !!state().editLog || button('logBtn').disabled,
      notice:
        message ??
        (failed
          ? 'Timer is only available until reload.'
          : state().editLog && clock.ms
            ? 'Finish editing to use this time in a new entry.'
            : ''),
      toggle,
      reset: resetClock,
      useTime,
      review,
    })
  }
  function setClock(value: Clock | null, persist = true) {
    clearInterval(tick)
    clock = value ?? { ms: 0, start: null }
    failed = persist && !write(key, value)
    drawClock()
    if (clock.start !== null) tick = setInterval(drawClock, 1000)
  }
  function toggle() {
    if (!state().log || !clock) return
    setClock(
      clock.start === null
        ? { ms: clock.ms, start: Date.now() }
        : { ms: elapsed(clock), start: null },
    )
  }
  function review() {
    if (!state().log || !clock) return
    if (clock.start !== null) toggle()
    const scope = key
    function focus() {
      if (!state().log || scope !== key || state().view !== 'unplanned') return
      openForm(true)
      $('workClock').scrollIntoView({ block: 'center' })
      button(button('clockUse').disabled ? 'clockToggle' : 'clockUse').focus()
    }
    if (state().view === 'unplanned') focus()
    else {
      window.addEventListener('hashchange', focus, { once: true })
      location.hash = 'unplanned'
    }
  }
  function resetClock() {
    if (state().log && confirm('Reset the timer without logging this time?')) setClock(null)
  }
  function useTime() {
    if (
      !drafts.valid('log') ||
      !clock?.ms ||
      clock.start !== null ||
      state().editLog ||
      button('logBtn').disabled
    )
      return
    if (drafts.pending()) {
      openForm(true)
      drawClock('Restore or discard the previous draft first.')
      return
    }
    if (getMin() && !confirm('Replace the minutes in the current draft with the timer duration?'))
      return
    openForm(true)
    const minutes = field('l_minc')
    minutes.value = String(Math.ceil(clock.ms / 60000))
    minutes.dispatchEvent(new Event('input', { bubbles: true }))
    if (drafts.stored()) setClock(null)
    minutes.focus()
  }
  window.addEventListener('storage', (e) => {
    if (key && state().log && (e.key === key || e.key === null))
      setClock(parseClock(read(key)), false)
  })
  function reset() {
    clearInterval(tick)
    clock = null
    key = ''
    $('timerDock').hidden = $('workClock').hidden = true
    render(null)
  }
  function sync() {
    const prefix = drafts.prefix()
    if (!state().log || !prefix) {
      reset()
      return
    }
    $('workClock').hidden = false
    if (key !== prefix + 'timer') {
      key = prefix + 'timer'
      setClock(parseClock(read(key)), false)
    } else drawClock()
  }
  return { sync, reset, drawClock }
}
