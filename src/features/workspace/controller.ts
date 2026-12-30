import { byId as $, element, button, field, selectField } from '../../shared/elements'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import type { Identity, Ticket, WorkLog } from '../../shared/domain.mts'
import { showMatches, type Match } from './SearchResults'
type Lookup = { shown: number; matches: Match[] }
type Filter = { text: string; scope: string; who: string; phase: string }
type Daily = { day: string; rows?: WorkLog[]; stop?: () => void; failed?: boolean }
interface Options {
  state: () => {
    db: Database
    view: string
    canBoard: boolean | null
    canLog: boolean | null
    logReady: boolean
    reviewer: boolean
    people: { n: string; id: string; active: boolean }[]
    tickets: Ticket[]
    stages: string[]
    user: Identity | null | undefined
    linkedMember: string | null
    editT: Ticket | null
    logs: WorkLog[]
    windowKey: string | undefined
  }
  esc: (v: unknown) => string
  LS: { get<T>(key: string, d: T): T; set: (k: string, v: unknown) => void }
  rosterMatch: (user: Identity | null | undefined, names: string[]) => string | undefined
  health: (t: Ticket) => string
  wdays: (d: string) => number
  today: () => string
  shift: (d: string, n: number) => string
  isWork: (d: string) => boolean
  fd: (d: string) => string
  stage: (s: string) => { kind: string } | undefined
  slabel: (s: string) => string
  isClosed: (t: Ticket) => boolean
  openT: (id: string, t?: Ticket) => void
  activityTime: Intl.DateTimeFormat
  resolveWork: (l: WorkLog, field: 'by') => WorkLog
  ticketRow: (t: Ticket) => Ticket
  completeBoard: () => Promise<Ticket[] | null>
  completeLogs: () => Promise<WorkLog[] | null>
  H: (m: number) => string
  sum: (rows: WorkLog[]) => number
  longQ: (l: WorkLog) => boolean
  showOwner: (name: string) => void
}
export function createWorkspace({
  state,
  esc,
  LS,
  rosterMatch,
  health,
  wdays,
  today,
  shift,
  isWork,
  fd,
  stage,
  slabel,
  isClosed,
  openT,
  activityTime,
  resolveWork,
  ticketRow,
  completeBoard,
  completeLogs,
  H,
  sum,
  longQ,
  showOwner,
}: Options) {
  const panel = $('insightPanel'),
    body = $('insightBody'),
    choice = selectField('myPerson')
  const dialog = element('globalSearch', HTMLDialogElement),
    query = field('globalQuery'),
    scope = selectField('globalScope')
  const status = $('globalStatus'),
    results = $('globalResults')
  const history = element('timeline', HTMLDetailsElement),
    historyRows = $('timelineRows')
  let mode = '',
    daily: Daily | null = null,
    lookup: Lookup | null = null,
    timeline: object | null = null
  let snapshots: {
    boardAccess: boolean
    logAccess: boolean
    tickets?: ReturnType<Options['completeBoard']>
    logs?: ReturnType<Options['completeLogs']>
  } | null = null
  const due = (t: Ticket) =>
    t.blocked ? !t.updatedOn || wdays(t.updatedOn) >= 2 : health(t) === 'due'
  const metric = (name: string, value: unknown) =>
    `<div><span class="muted">${esc(name)}</span><strong>${esc(value)}</strong></div>`
  const option = (key: string, label: string) =>
    `<option value="${esc(key)}">${esc(label)}</option>`
  const ticketButton = (
    t: Ticket,
    info: string,
  ) => `<button type="button" class="workRow" data-work="${esc(t.id)}">
    <span><b>#${esc(t.no)}</b> ${esc(t.title)}</span><small>${esc(info)}</small>
    ${t.blocked ? `<small class="workBlocked">Blocked${t.kendala ? ' · ' + esc(t.kendala) : ''}</small>` : ''}</button>`

  function stopDaily() {
    daily?.stop?.()
    daily = null
  }
  function todayLogs() {
    const { db, logs, windowKey, logReady } = state(),
      day = today()
    const [start, , end] = windowKey?.split('/') || []
    if (logReady && (windowKey === 'all' || (start && end && start <= day && day <= end))) {
      stopDaily()
      return logs.filter((l) => l.date === day)
    }
    // The selected report may be historical. Watch just today while this panel is open.
    if (daily?.day !== day) {
      stopDaily()
      const current: Daily = { day }
      daily = current
      current.stop = db.collection('unplanned', [day, day]).onSnapshot(
        (s) => {
          if (daily !== current) return
          current.rows = s.docs.map((d) => ({ ...d.data(), id: d.id }))
          renderPanel()
        },
        () => {
          if (daily !== current) return
          current.failed = true
          renderPanel()
        },
      )
    }
    return daily?.rows?.map((l) => resolveWork(l, 'by'))
  }

  function personal() {
    const { people, user, linkedMember, tickets, canLog } = state()
    const available = people.filter((p) => p.active)
    const key = 'workspace.' + user?.uid
    const matched = rosterMatch(
      user,
      available.map((x) => x.n),
    )
    const suggested = linkedMember || available.find((p) => p.n === matched)?.id
    const selected = available.find((p) => p.id === LS.get(key, suggested))
    const options = option('', 'Choose a person') + available.map((p) => option(p.id, p.n)).join('')
    if (choice.innerHTML !== options) choice.innerHTML = options
    choice.value = selected?.id || ''
    if (!selected) {
      stopDaily()
      return '<p>Choose your name to see assignments and check-ins. Your selection stays on this device.</p>'
    }
    const mine = tickets
      .filter((t) => t.pic === selected.n)
      .sort(
        (a, b) =>
          Number(!!b.blocked) - Number(!!a.blocked) ||
          Number(due(b)) - Number(due(a)) ||
          (a.updatedOn || '').localeCompare(b.updatedOn || ''),
      )
    function deadline(t: Ticket) {
      if (due(t)) return 'Check-in due'
      if (!t.updatedOn || (!t.blocked && stage(t.status)?.kind !== 'dev')) return ''
      let day = t.updatedOn
      let n = 0
      for (let i = 0; i < 30 && n < 2; i++) {
        day = shift(day, 1)
        if (isWork(day)) n++
      }
      if (n < 2) return ''
      return 'Check in by ' + fd(day)
    }
    const focus = mine.filter((t) => due(t) || t.blocked)
    const group = (title: string, items: Ticket[]) =>
      items.length
        ? `<h3>${title} · ${items.length}</h3>${items.map((t) => ticketButton(t, [slabel(t.status), deadline(t)].filter(Boolean).join(' · '))).join('')}`
        : ''
    let hours = '',
      entries = ''
    if (canLog) {
      const rows = todayLogs()?.filter((l) => l.by === selected.n)
      hours = metric(
        'Logged today',
        rows ? H(sum(rows.filter((l) => !longQ(l)))) : daily?.failed ? 'Unavailable' : '…',
      )
      if (rows) {
        entries =
          '<h3>Today’s work log</h3>' +
          (rows.length
            ? rows
                .map(
                  (l) =>
                    `<p class="todayEntry"><b>${esc(H(+l.minutes || 0))}</b> ${esc(l.desc)}${longQ(l) ? ' · Pending confirmation, excluded from total' : ''}</p>`,
                )
                .join('')
            : '<p class="muted">No entries today.</p>')
      }
    } else stopDaily()
    return `<div class="sprintMetrics">${metric('Assigned', mine.length)}${metric('Check-ins due', mine.filter(due).length)}
      ${metric('Blocked', mine.filter((t) => t.blocked).length)}${hours}</div>
      <div class="todayColumns"><div>${group('Needs attention', focus) || '<p>No blockers or overdue check-ins.</p>'}
      ${group(
        'Other assignments',
        mine.filter((t) => !focus.includes(t)),
      )}</div><div>${entries}</div></div>`
  }

  function bottlenecks() {
    const grouped = new Map<string, { t: Ticket; days: number }[]>()
    let unknown = 0
    for (const t of state().tickets) {
      if (
        !t.statusSince ||
        !/^\d{4}-\d\d-\d\d$/.test(t.statusSince) ||
        t.statusSince > today() ||
        !Number.isFinite(Date.parse(t.statusSince))
      ) {
        unknown++
        continue
      }
      const days = wdays(t.statusSince)
      if (days < 3) continue
      if (!grouped.has(t.status)) grouped.set(t.status, [])
      grouped.get(t.status)!.push({ t, days })
    }
    const groups = [...grouped]
      .map(([name, rows]) => [name, rows.sort((a, b) => b.days - a.days)] as const)
      .sort((a, b) => b[1][0]!.days - a[1][0]!.days)
    return (
      '<p class="muted">Across the board · At least 3 working days in the same stage. Check-ins do not restart the clock.</p>' +
      (groups
        .map(
          ([name, rows]) =>
            `<h3>${esc(slabel(name))} · ${rows.length}</h3>` +
            rows
              .map(({ t, days }) =>
                ticketButton(
                  t,
                  days + ' working days · ' + (t.pic || 'Unassigned') + ' · Since ' + t.statusSince,
                ),
              )
              .join(''),
        )
        .join('') || '<p>No tickets have reached the threshold.</p>') +
      (unknown
        ? `<p class="muted">Excluded due to missing or invalid stage dates · ${unknown}</p>`
        : '')
    )
  }

  function workload() {
    const { people, tickets } = state()
    const owners = new Map<string, Ticket[]>(people.filter((p) => p.active).map((p) => [p.n, []]))
    for (const t of tickets) {
      const name = t.pic || ''
      if (!owners.has(name)) owners.set(name, [])
      owners.get(name)!.push(t)
    }
    const groups = [...owners].sort((a, b) => b[1].length - a[1].length)
    const max = Math.max(1, ...groups.map(([, rows]) => rows.length))
    const columns = ['Person', 'Open', 'Dev / SIT', 'Waiting', 'Blocked', 'Due']
    return `<p class="muted">All open tickets by owner. Each ticket counts once in Open. Blocked and due can overlap. Select a name to inspect their tickets.</p>
      <div class="workGrid"><table class="tb"><thead><tr>${columns.map((c, i) => `<th class="${i ? 'n' : ''}">${c}</th>`).join('')}</tr></thead>
      <tbody>${groups
        .map(([name, rows]) => {
          const count = (kind: string) => rows.filter((t) => stage(t.status)?.kind === kind).length
          return `<tr><td>${name ? `<button class="lk" type="button" data-owner="${esc(name)}">${esc(name)}</button>` : 'Unassigned'}</td>
          <td class="n"><span class="loadBar"><i style="width:${(100 * rows.length) / max}%"></i></span>${rows.length}</td>
          <td class="n">${count('dev')}</td><td class="n">${count('wait')}</td>
          <td class="n">${rows.filter((t) => t.blocked).length}</td><td class="n">${rows.filter(due).length}</td></tr>`
        })
        .join('')}</tbody></table></div>`
  }

  function renderPanel() {
    const { view, canBoard } = state()
    const visible = canBoard && view === 'board' && !$('reportsPane').hidden
    $('insights').hidden = !visible
    if (visible && $('reportsPane').classList.contains('personal')) mode = 'mine'
    panel.hidden = !visible || !mode
    $('myChoice').hidden = mode !== 'mine'
    for (const b of $('insightMenu').querySelectorAll<HTMLElement>('[data-insight]'))
      b.setAttribute('aria-pressed', String(b.dataset.insight === mode))
    if (panel.hidden || mode !== 'mine') stopDaily()
    if (panel.hidden) {
      body.replaceChildren()
      return
    }
    body.innerHTML = mode === 'mine' ? personal() : mode === 'team' ? workload() : bottlenecks()
  }
  choice.onchange = () => {
    LS.set('workspace.' + state().user?.uid, choice.value)
    renderPanel()
  }
  $('insightMenu').onclick = (e) => {
    if (!(e.target instanceof Element)) return
    const next = e.target.closest<HTMLElement>('[data-insight]')?.dataset.insight
    if (next) {
      mode = mode === next ? '' : next
      renderPanel()
    }
  }
  body.onclick = (e) => {
    if (!(e.target instanceof Element)) return
    if (!state().canBoard) return
    const button = e.target.closest('button')
    if (button?.dataset.work) openT(button.dataset.work)
    if (button?.dataset.owner) {
      mode = ''
      showOwner(button.dataset.owner)
    }
  }

  // Keep reviewer-only events out of the ordinary ticket subscription.
  function setTicket(t: Ticket | null) {
    timeline = null
    history.open = false
    history.hidden = !t || !state().reviewer || !state().canBoard
    historyRows.replaceChildren()
  }
  function describe(event: Awaited<ReturnType<Database['ticketHistory']>>[number]) {
    const a: Record<string, unknown> = event.before ?? {},
      b: Record<string, unknown> = event.after ?? {}
    const label = event.undoOf
      ? 'Undone'
      : event.restoredFrom
        ? 'Restored'
        : !event.before
          ? 'Created'
          : !event.after
            ? 'Deleted'
            : 'Updated'
    const keys = {
      status: 'Stage',
      pic: 'Owner',
      blocked: 'Blocked',
      kendala: 'Blocker',
      update: 'Update',
      title: 'Title',
      updatedOn: 'Check-in',
      statusSince: 'Stage since',
    }
    const value = (v: unknown) => (v === true ? 'Yes' : v === false ? 'No' : esc(v || '—'))
    const changes = Object.entries(keys)
      .filter(([k]) => a[k] !== b[k])
      .map(([k, name]) => `<div><b>${name}</b> ${value(a[k])} → ${value(b[k])}</div>`)
    return `<li><strong>${label}</strong> · ${esc(activityTime.format(event.at.toDate()))} WIB
      <small>${esc(event.email)}</small>${changes.join('') || 'No visible field changes.'}</li>`
  }
  async function loadHistory() {
    const { editT, db, canBoard, reviewer } = state()
    if (
      !history.open ||
      !editT ||
      !reviewer ||
      !canBoard ||
      !element('tdlg', HTMLDialogElement).open
    )
      return
    const request = (timeline = {})
    historyRows.textContent = 'Loading ticket history…'
    try {
      const events = await db.ticketHistory(editT.id)
      if (timeline !== request || !state().reviewer || !state().canBoard) return
      historyRows.innerHTML = events.length
        ? `<ol>${events.map(describe).join('')}</ol>`
        : 'No recorded changes.'
    } catch {
      if (timeline === request)
        historyRows.innerHTML =
          'Could not load history. <button type="button" class="lk">Retry</button>'
    }
  }
  history.ontoggle = () => {
    if (history.open) loadHistory()
    else {
      timeline = null
      historyRows.replaceChildren()
    }
  }
  historyRows.onclick = (e) => {
    if (!(e.target instanceof Element)) return
    if (e.target.closest('button')) loadHistory()
  }
  element('tdlg', HTMLDialogElement).addEventListener('close', () => {
    if (!element('tdlg', HTMLDialogElement).open) setTicket(null)
  })

  let recent: Filter[] = []
  const who = selectField('searchPerson'),
    phase = selectField('searchStatus')
  const currentFilter = () => ({
    text: query.value.trim(),
    scope: scope.value,
    who: who.value,
    phase: phase.value,
  })
  const savedKey = () => 'search.' + state().user?.uid
  const saved = () => {
    const rows = LS.get<Filter[]>(savedKey(), [])
    return Array.isArray(rows)
      ? rows.filter((x) => x && typeof x.text === 'string').slice(0, 10)
      : []
  }
  function searchHistory() {
    const slot = $('searchHistory')
    slot.replaceChildren()
    for (const [title, rows] of [
      ['Saved', saved()],
      ['Recent this session', recent],
    ] as const) {
      const visible = rows.filter((r) => [...scope.options].some((o) => o.value === r.scope))
      if (!visible.length) continue
      const heading = document.createElement('h3')
      heading.textContent = title
      slot.append(heading)
      for (const r of visible) {
        const line = document.createElement('div'),
          select = document.createElement('button')
        select.type = 'button'
        select.className = 'lk'
        select.textContent = [r.text, r.who, r.phase, r.scope].filter(Boolean).join(' · ')
        select.onclick = () => {
          query.value = r.text
          scope.value = r.scope
          for (const [field, value] of [
            [who, r.who],
            [phase, r.phase],
          ] as const) {
            if (value && ![...field.options].some((o) => o.value === value)) {
              field.add(new Option(value + ' (saved filter)', value))
            }
            field.value = value || ''
          }
          invalidate()
          query.focus()
        }
        line.append(select)
        if (title === 'Saved') {
          const remove = document.createElement('button')
          remove.type = 'button'
          remove.className = 'lk'
          remove.textContent = 'Remove'
          remove.onclick = () => {
            LS.set(
              savedKey(),
              saved().filter((x) => JSON.stringify(x) !== JSON.stringify(r)),
            )
            searchHistory()
          }
          line.append(remove)
        }
        slot.append(line)
      }
    }
  }
  const remember = (r: Filter, rows: Filter[], max: number) =>
    [r, ...rows.filter((x) => JSON.stringify(x) !== JSON.stringify(r))].slice(0, max)
  $('saveSearch').onclick = () => {
    const r = currentFilter()
    if (!dialog.open || !state().user) return
    if (!r.text && !r.who && !r.phase) {
      status.textContent = 'Enter a query or choose a filter first.'
      return
    }
    LS.set(savedKey(), remember(r, saved(), 10))
    searchHistory()
    status.textContent =
      JSON.stringify(saved()[0]) === JSON.stringify(r)
        ? 'Saved on this device.'
        : 'Could not save on this device.'
  }
  function clearSearch() {
    $('searchHistory').replaceChildren()
    element('searchOptions', HTMLDetailsElement).open = false
    who.replaceChildren()
    phase.replaceChildren()
    lookup = null
    snapshots = null
    query.value = ''
    showMatches(null)
    status.textContent = ''
    button('globalGo').disabled = false
  }
  function closeSearch() {
    if (dialog.open) dialog.close()
    clearSearch()
  }
  $('globalClose').onclick = closeSearch
  dialog.addEventListener('close', () => {
    if (!dialog.open) clearSearch()
  })
  button('globalButton').onclick = () => {
    const { canBoard, canLog, logReady } = state()
    const logs = canLog && logReady
    if (!canBoard && !logs) return
    clearSearch()
    snapshots = { boardAccess: !!canBoard, logAccess: !!logs }
    scope.innerHTML =
      (canBoard && logs ? option('all', 'All work') : '') +
      (canBoard
        ? option('board', 'Board and archive') +
          option('active', 'Active board') +
          option('archive', 'Archive')
        : '') +
      (logs ? option('logs', 'Unplanned work') : '')
    who.innerHTML =
      option('', 'Everyone') +
      state()
        .people.map((p) => option(p.n, p.n))
        .join('')
    phase.innerHTML =
      option('', 'Any status') +
      [...(canBoard ? state().stages : []), ...(logs ? ['Done', 'In progress'] : [])]
        .map((v) => option(v, v))
        .join('')
    searchHistory()
    status.textContent = 'Search across all dates. Choose a scope to narrow the search.'
    dialog.showModal()
    query.focus()
  }

  function matchText(values: unknown[], words: string[]) {
    const text = values.join(' ').toLowerCase()
    return words.every((word) => text.includes(word))
  }
  function showResults() {
    if (!lookup) return
    const { matches } = lookup
    const start = lookup.shown
    lookup.shown = Math.min(start + 25, matches.length)
    showMatches({ ...lookup })
    status.textContent = matches.length
      ? `Showing ${lookup.shown} of ${matches.length}`
      : 'No matches. Try a different term or scope.'
    if (start) {
      const next = results.children[start]
      if (next instanceof HTMLElement) (next.querySelector('summary') || next).focus()
    }
  }
  function invalidate() {
    lookup = null
    showMatches(null)
    button('globalGo').disabled = false
    status.textContent = 'Press Enter or select Search.'
  }
  scope.onchange = who.onchange = phase.onchange = query.oninput = invalidate
  $('globalForm').onsubmit = async (e) => {
    e.preventDefault()
    invalidate()
    const words = query.value
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/^#/, ''))
      .filter(Boolean)
    const filter = currentFilter()
    if (!words.length && !filter.who && !filter.phase) {
      status.textContent = 'Enter a search term.'
      return
    }
    const { canBoard, canLog, logReady, tickets } = state()
    const type = scope.value
    const board = type !== 'logs',
      logs = type === 'all' || type === 'logs'
    if ((board && !canBoard) || (logs && (!canLog || !logReady))) {
      closeSearch()
      return
    }
    const request: Lookup = { shown: 0, matches: [] }
    lookup = request
    button('globalGo').disabled = true
    status.textContent = 'Searching…'
    // Reuse reads during one search session, including requests still in flight.
    const cache = snapshots
    if (!cache) return
    if (board && type !== 'active') cache.tickets ??= completeBoard()
    if (logs) cache.logs ??= completeLogs()
    const [all, entries] = await Promise.all([
      board ? (type === 'active' ? tickets : cache.tickets) : [],
      logs ? cache.logs : [],
    ])
    if (!all) delete cache.tickets
    if (!entries) delete cache.logs
    if (request !== lookup || !dialog.open) return
    button('globalGo').disabled = false
    if (!all || !entries) {
      status.textContent = 'Search incomplete. Please try again.'
      return
    }
    recent = remember(filter, recent, 5)
    searchHistory()
    const accepts = (name?: string, status?: string) =>
      (!filter.who || filter.who === name) && (!filter.phase || filter.phase === status)
    const found = all
      .filter(
        (t) =>
          accepts(t.pic, t.status) &&
          (type !== 'archive' || isClosed(t)) &&
          matchText([t.no, t.title, t.pic, t.status, t.kendala, t.update], words),
      )
      .sort(
        (a, b) =>
          Number(b.no === words[0]) - Number(a.no === words[0]) ||
          Number(isClosed(a)) - Number(isClosed(b)),
      )
    const work = entries
      .filter(
        (l) =>
          accepts(l.by, l.status) &&
          matchText(
            [l.desc, l.by, l.date, l.ticket, l.delayed, l.reqBy, l.type, l.status, l.notes],
            words,
          ),
      )
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    request.matches = [
      ...found.map((ticket) => ({
        ticket,
        stage: slabel(ticket.status),
        source: isClosed(ticket) ? 'Archive' : 'Board',
      })),
      ...work.map((log) => ({ log, hours: H(+log.minutes || 0) })),
    ]
    showResults()
  }
  results.onclick = async (e) => {
    if (!lookup || !(e.target instanceof Element)) return
    if (e.target.id === 'globalMore') {
      showResults()
      return
    }
    const button = e.target.closest<HTMLButtonElement>('[data-result]')
    if (!button || !state().canBoard) return
    const request = lookup
    const match = request.matches[Number(button.dataset.result)]
    if (!match || !('ticket' in match)) return
    const { id } = match.ticket
    button.disabled = true
    try {
      const latest = await state().db.ticketById(id)
      if (request !== lookup || !state().canBoard || !dialog.open) return
      if (!latest) {
        status.textContent = 'This ticket was deleted. Search again.'
        return
      }
      closeSearch()
      openT(id, ticketRow(latest))
    } catch {
      if (request === lookup) status.textContent = 'Could not open this ticket. Please try again.'
    } finally {
      button.disabled = false
    }
  }

  function sync() {
    const { user, view, canBoard, canLog, logReady, reviewer } = state()
    button('globalButton').hidden = !user || !(canBoard || canLog)
    button('globalButton').disabled = !canBoard && !logReady
    if (
      dialog.open &&
      (button('globalButton').hidden ||
        snapshots?.boardAccess !== !!canBoard ||
        snapshots?.logAccess !== !!(canLog && logReady))
    )
      closeSearch()
    if (!reviewer || !canBoard) setTicket(null)
    if (view !== 'board' || !canBoard) {
      stopDaily()
      $('insights').hidden = true
    }
  }
  function reset() {
    mode = ''
    recent = []
    stopDaily()
    choice.replaceChildren()
    body.replaceChildren()
    $('insights').hidden = button('globalButton').hidden = true
    closeSearch()
    setTicket(null)
  }
  return { sync, reset, renderPanel, setTicket }
}
