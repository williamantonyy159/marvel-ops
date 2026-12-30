import { dates, metrics, forecast } from './planning.mts'
import type { SprintPlan, SprintItem, Ticket, Leave } from '../../shared/domain.mts'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import { errorCode } from '../../shared/auth.mts'
import { element, byId as $, button, field, selectField } from '../../shared/elements'
type Inputs = Awaited<ReturnType<Database['planningInputs']>>
type Plan = SprintPlan & { id: string }
export type Row = SprintItem & { info: Ticket | undefined }
interface Session {
  edit: boolean
  dirty: boolean
  loading: boolean
  rows: Row[]
  previous: SprintItem[]
  plan?: Plan
  days: string[]
  metrics?: ReturnType<typeof metrics>
  inputs?: Inputs | null
  request?: { first: string; last: string } | null
}
export type PlannerView = {
  rows: Row[]
  edit: boolean
  summary: ReturnType<typeof metrics>
  today: string
  H: (m: number) => string
}
interface Options {
  esc: (v: unknown) => string
  state: () => {
    db: Pick<
      Database,
      'listSprints' | 'readSprint' | 'saveSprint' | 'ticketById' | 'planningInputs'
    >
    edit: boolean
    board: boolean
    canLog: boolean
    logReady: boolean
    tickets: Ticket[]
  }
  today: () => string
  shift: (day: string, n: number) => string
  isWork: (day: string) => boolean
  H: (m: number) => string
  capacity: (
    start: string,
    end: string,
    leave: Leave[],
  ) => { people: { name: string }[]; total: number; leave: number }
  holidayNote: (start: string, end: string) => string
  longQ: (log: Inputs['logs'][number]) => boolean
  ticketRow: (t: Ticket) => Ticket
  renderRows: (view: PlannerView | null) => void
}
export function mountPlanner({
  renderRows,
  esc,
  state,
  today,
  shift,
  isWork,
  H,
  capacity,
  holidayNote,
  longQ,
  ticketRow,
}: Options) {
  const panel = element('planner', HTMLDetailsElement),
    form = element('planForm', HTMLFormElement),
    select = selectField('planSelect'),
    rowsBox = $('planRows')
  const status = $('planStatus'),
    save = button('planSave'),
    newButton = button('planNew'),
    refresh = button('planReload')
  const opt = (value: string, text: string) => `<option value="${esc(value)}">${esc(text)}</option>`
  const hours = (m: number | null) => (m == null ? '—' : H(m))

  const stat = (title: string, value: string | number, detail: string | number) =>
    `<div><span class="muted">${esc(title)}</span><strong>${esc(value)}</strong><small>${esc(detail)}</small></div>`
  let session: Session | null = null,
    forecastTimer: ReturnType<typeof setTimeout> | undefined
  const current = (s: Session) => session === s && state().board
  const readers = () => state().canLog && state().logReady
  function reset() {
    clearTimeout(forecastTimer)
    session = null
    panel.open = false
    panel.hidden = true
    select.replaceChildren()
    form.reset()
    form.hidden = true
    renderRows(null)
    for (const id of ['planCapacity', 'planStatus', 'planPick']) $(id).replaceChildren()
    field('planReserve').value = ''
  }
  function sync() {
    const { board, edit } = state()
    if (!board) {
      if (session) reset()
      panel.hidden = true
      return
    }
    panel.hidden = false
    if (!session) return
    if (session.edit !== edit) {
      reset()
      panel.hidden = false
      return
    }
    if (!readers()) {
      session.inputs = null
      session.request = null
      $('planCapacity').replaceChildren()
      $('planForecast').hidden = true
    } else if (session.plan && !session.loading && panel.open) {
      if (!session.request) requestForecast()
      else if (session.inputs) renderCapacity()
    }
  }
  function controls(busy: boolean) {
    if (!session) return
    session.loading = busy
    select.disabled = busy
    refresh.disabled = busy
    newButton.hidden = !session.edit
    newButton.disabled = busy
    save.hidden = !session.edit
    save.disabled = busy
    element('planFields', HTMLFieldSetElement).disabled = busy || !session.edit
    $('planAddBar').hidden = !session.edit
  }
  const changeOK = () => !session?.dirty || confirm('Discard unsaved sprint changes?')
  async function load(id?: string | null, create = false) {
    if (!state().board) return
    const { db, edit } = state()
    const s: Session = { edit, dirty: false, loading: true, rows: [], previous: [], days: [] }
    session = s
    clearTimeout(forecastTimer)
    form.hidden = true
    renderRows(null)
    controls(true)
    status.textContent = 'Loading sprints…'
    try {
      const plans = await db.listSprints()
      if (!current(s)) return
      const day = today()
      const found =
        plans.find((p) => p.id === id) ||
        plans.find((p) => p.start <= day && p.end >= day) ||
        plans.filter((p) => p.start > day).at(-1) ||
        plans[0]
      s.plan =
        create || !found
          ? { id: '', version: 0, name: '', goal: '', start: day, end: shift(day, 13) }
          : found
      const plan = s.plan
      select.innerHTML =
        plans.map((p) => opt(p.id, p.name + ' · ' + p.start)).join('') +
        (!plan.id ? opt('', edit ? 'New sprint' : 'No sprints') : '')
      select.value = plan.id
      if (!plan.id && !edit) {
        status.textContent = 'No sprints planned yet.'
        return
      }
      if (plan.id) {
        s.previous = await db.readSprint(plan)
        if (!current(s)) return
        const active = new Map(state().tickets.map((t) => [t.id, t]))
        // Archived commitments may no longer be in the live board window.
        const missing = s.previous.filter((row) => !active.has(row.ticket))
        for (let i = 0; i < missing.length; i += 10) {
          const extra = await Promise.all(
            missing.slice(i, i + 10).map((r) => db.ticketById(r.ticket)),
          )
          if (!current(s)) return
          for (const t of extra) if (t) active.set(t.id, ticketRow(t))
        }
        s.rows = s.previous.map((r) => ({ ...r, info: active.get(r.ticket) }))
      }
      field('planName').value = plan.name
      field('planGoal').value = plan.goal
      field('planStart').value = plan.start
      field('planEnd').value = plan.end
      field('planReserve').value = ''
      form.hidden = false
      status.textContent = plan.id
        ? 'Loaded. Refresh to include later board changes.'
        : 'Select tickets and enter their estimated hours.'
      drawRows()
      requestForecast()
    } catch (err) {
      if (current(s))
        status.textContent =
          errorCode(err) === 'edit-conflict'
            ? 'Sprint changed. Refresh to load it.'
            : 'Cannot load sprint plans. Check your connection and board access, then refresh.'
    } finally {
      if (current(s)) controls(false)
    }
  }
  function drawRows() {
    if (!session) return
    const s = session,
      ids = new Set(s.rows.map((r) => r.ticket))
    const available = state().tickets.filter((t) => !ids.has(t.id) && /^\d{1,32}$/.test(t.id))
    selectField('planPick').innerHTML =
      opt('', 'Choose an active ticket') +
      available.map((t) => opt(t.id, '#' + t.no + ' · ' + t.title)).join('')
    button('planAdd').disabled = !available.length
    calculate()
  }
  function totals() {
    return (session?.rows ?? []).map((r) => ({
      ...r,
      estimate: r.estimate || 0,
      status: r.info?.status,
      statusSince: r.info?.statusSince,
    }))
  }
  function calculate() {
    if (!session) return
    const s = session
    s.days = dates(field('planStart').value, field('planEnd').value)
    const m = (s.metrics = metrics(totals(), s.days, isWork, today()))
    renderRows({
      rows: s.rows.map((row) => ({ ...row })),
      edit: s.edit,
      summary: m,
      today: today(),
      H,
    })
    renderCapacity()
  }
  function requestForecast() {
    clearTimeout(forecastTimer)
    if (!session) return
    const s = session,
      box = $('planCapacity')
    s.inputs = null
    s.request = null
    $('planForecast').hidden = !readers()
    if (!readers() || !s.days?.length) {
      box.replaceChildren()
      return
    }
    const from = s.days[0] ?? '',
      to = s.days.at(-1) ?? '',
      anchor = from < today() ? from : today()
    const first = shift(anchor, -28),
      last = shift(anchor, -1)
    const request = (s.request = { first, last })
    box.textContent = 'Loading leave and recent unplanned work…'
    forecastTimer = setTimeout(async () => {
      if (!current(s) || !readers() || s.request !== request) return
      try {
        const inputs = await state().db.planningInputs(from, to, first, last)
        if (!current(s) || !readers() || s.request !== request) return
        s.inputs = inputs
        renderCapacity()
      } catch {
        if (current(s) && s.request === request)
          box.textContent = 'Capacity unavailable. Check access and refresh.'
      }
    }, 250)
  }
  function renderCapacity() {
    if (!session) return
    const s = session,
      box = $('planCapacity')
    if (!s.metrics || !s.request || !s.inputs || !readers() || !s.days.length) return
    if (!field('planReserve').validity.valid) {
      box.textContent = 'Use a nonnegative number with up to two decimal places.'
      return
    }
    const from = s.days[0] ?? '',
      to = s.days.at(-1) ?? '',
      { first, last } = s.request
    const team = capacity(from, to, s.inputs.leave)
    const internal = new Set(team.people.map((p) => p.name))
    const committed = s.rows.reduce(
      (n, r) => n + (internal.has(r.info?.pic ?? '') ? r.estimate || 0 : 0),
      0,
    )
    const reserve = field('planReserve').value
    const f = forecast({
      available: team.total,
      days: s.metrics.count,
      committed,
      history: dates(first, last).filter(isWork).length,
      logs: s.inputs.logs,
      excluded: longQ,
      reserve: reserve !== '' ? Math.round(+reserve * 60) : null,
    })
    box.innerHTML = `<div class="sprintMetrics">${stat('Available', H(team.total), H(team.leave) + ' leave deducted')}
        ${stat('Unplanned reserve', hours(f.interruptions), reserve !== '' ? 'Scenario' : f.rate == null ? 'No history' : H(f.rate) + ' per working day')}
        ${stat('Sprint capacity', hours(f.budget), 'After reserve')}
        ${stat((f.margin ?? 0) < 0 ? 'Over capacity' : 'Headroom', f.margin == null ? '—' : hours(Math.abs(f.margin)), H(committed) + ' internal commitments')}</div>
        ${
          f.budget !== null && f.budget > 0
            ? `<label>Internal commitments · ${Math.round((100 * committed) / f.budget)}% of capacity
          <progress max="${Math.max(f.budget, committed)}" value="${committed}" class="${committed > f.budget ? 'over' : ''}"></progress></label>`
            : ''
        }
        <p class="muted">Full sprint · Internal team only. ${H(s.metrics.estimate - committed)} outside the internal roster excluded.
          Baseline uses counted unplanned work from ${first} through ${last}.
          ${f.rate === null ? 'Enter a reserve to model interruptions without history.' : ''}
          ${esc(holidayNote(from, to))}</p>`
  }
  function dirty() {
    if (session) session.dirty = true
    status.textContent = 'Unsaved changes'
  }
  panel.ontoggle = () => {
    if (!panel.open || !state().board) return
    if (!session) load()
    else if (!session.loading && session.plan && !session.request && session.days) requestForecast()
  }
  newButton.onclick = () => {
    if (state().edit && changeOK()) load(null, true)
  }
  refresh.onclick = () => {
    if (changeOK()) load(session?.plan?.id)
  }
  select.onchange = () => {
    if (changeOK()) load(select.value)
    else if (session?.plan) select.value = session.plan.id
  }
  field('planReserve').oninput = renderCapacity
  field('planReserve').onkeydown = (e) => {
    if (e.key === 'Enter') e.preventDefault()
  }
  button('planAdd').onclick = () => {
    if (!session?.edit || session.loading) return
    const t = state().tickets.find((t) => t.id === selectField('planPick').value)
    if (!t) {
      status.textContent = 'Choose a current ticket. Refresh to load recent board changes.'
      return
    }
    if (session.rows.some((r) => r.ticket === t.id)) return
    session.rows.push({ ticket: t.id, estimate: null, actual: null, info: t })
    dirty()
    drawRows()
    rowsBox.lastElementChild?.querySelector('input')?.focus()
  }
  rowsBox.onclick = (e) => {
    const button =
      e.target instanceof Element ? e.target.closest<HTMLElement>('[data-remove]') : null
    if (!button || !session?.edit || session.loading) return
    const index = Number(button.dataset.remove)
    if (!session.rows[index]) return
    if (
      session.rows[index].actual != null &&
      !confirm('Remove this ticket and its recorded hours from this sprint?')
    )
      return
    session.rows.splice(index, 1)
    dirty()
    drawRows()
  }
  element('planFields', HTMLFieldSetElement).oninput = (e) => {
    if (!session?.edit || session.loading || e.target === selectField('planPick')) return
    const input = e.target
    if (!(input instanceof HTMLInputElement)) return
    dirty()
    if (input.dataset.hours === 'estimate' || input.dataset.hours === 'actual') {
      const row = session.rows[Number(input.closest('tr')?.dataset.row)]
      if (!row) return
      row[input.dataset.hours] =
        input.value === '' || !input.validity.valid ? null : Math.round(+input.value * 60)
      calculate()
    } else if (input.id === 'planStart' || input.id === 'planEnd') {
      session.inputs = null
      calculate()
      requestForecast()
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const s = session
    if (!s?.plan || !s.edit || !state().edit || s.loading) return
    const plan = {
      ...s.plan,
      name: field('planName').value.trim(),
      goal: field('planGoal').value.trim(),
      start: field('planStart').value,
      end: field('planEnd').value,
    }
    if (!plan.name || !dates(plan.start, plan.end).length) {
      status.textContent = 'Enter a sprint name and valid dates spanning at most 366 days.'
      return
    }
    if (!s.rows.length || s.rows.some((r) => !r.estimate)) {
      status.textContent = 'Add at least one ticket and estimate every ticket.'
      return
    }
    const items = s.rows.map(({ ticket, estimate, actual }) => ({ ticket, estimate, actual }))
    controls(true)
    status.textContent = 'Saving sprint…'
    try {
      const saved = await state().db.saveSprint(plan, items, s.previous)
      if (!current(s)) return
      s.plan = saved
      s.previous = items
      s.dirty = false
      if (!plan.id) select.value = ''
      const option = select.selectedOptions[0]
      if (option) option.value = saved.id
      if (option) option.textContent = plan.name + ' · ' + plan.start
      status.textContent = 'Sprint saved. Refresh to include later board changes.'
    } catch (error) {
      if (current(s))
        status.textContent =
          errorCode(error) === 'edit-conflict'
            ? 'Another editor saved this sprint. Copy your changes before refreshing.'
            : 'Could not save. Your edits are still here. Check your connection and access.'
    } finally {
      if (current(s)) controls(false)
    }
  }
  window.addEventListener('beforeunload', (e) => {
    if (session?.dirty) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  return { sync, reset }
}
