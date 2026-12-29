import { selectBoard, stages, type BoardInput, type Ticket } from './board'
import { byId as $, element, field, button, selectField } from '../../shared/elements'
import type { GridHandle } from './TicketGrid'
import type { Writes } from './editor'
import type { SavedView } from '../../shared/domain.mts'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
interface Archive {
  limit: number | null
  focusNext: number | null | undefined
  stop?: () => void
  rows?: Ticket[] | null
}
interface Context extends Writes, Pick<BoardInput, 'since' | 'wdays' | 'ago' | 'pname'> {
  currentSession: () => object | null
  pic: string
  devOnly: boolean
  canBoard: boolean
  view: string
  workspace: { renderPanel: () => void } | undefined
  toolsUI: { quick: (id: string) => void } | undefined
  names: () => string[]
  limit: () => number
  mineName: () => string | undefined
  openT: (id: string | null) => void
  renderGrid: GridHandle
  band: () => void
  slabel: (stage: string) => string
  copyTickets: () => void
  exportTickets: () => void
  esc: (s: unknown) => string
  av: (s?: string) => string
  LS: { set: (key: string, value: boolean) => void }
  watchTickets: Database['watchTickets']
  archiveStages: string[]
  ticketRow: (ticket: Ticket) => Ticket
}
export function createBoard(ctx: Context) {
  const {
    db,
    today,
    canEditBoard,
    offerUndo,
    saveError,
    since,
    wdays,
    ago,
    pname,
    mineName,
    openT,
    renderGrid,
    band,
    slabel,
    copyTickets,
    exportTickets,
    esc,
    av,
    LS,
    archiveStages,
    ticketRow,
  } = ctx
  let archive: Archive | null = null,
    archiveLimit = 25,
    archiveFilter = ''
  const tip = $('tip')
  let matchIndex = -1,
    findOrigin: number | null = null
  function findOnBoard(action = 'search', previous?: string) {
    const q = field('findTicket').value.trim().toLowerCase().replace(/^#/, '')
    if (action === 'search') {
      if (q && findOrigin === null) findOrigin = $('ticketGrid').scrollLeft
      if (!q && findOrigin !== null) {
        $('ticketGrid').scrollLeft = findOrigin
        findOrigin = null
      }
    }
    const cards = [...$('ticketGrid').querySelectorAll<HTMLElement>('.card')]
    const attention = action === 'attention' || (action === 'refresh' && !q && previous)
    const matches = cards.filter((c) =>
      attention
        ? ['due', 'blocked'].includes(c.dataset.health ?? '')
        : q &&
          [c.querySelector('.no'), c.querySelector('.tt')].some((x) =>
            x?.textContent?.toLowerCase().includes(q),
          ),
    )
    const retained = matches.findIndex((c) => c.dataset.id === previous)
    matchIndex = !matches.length
      ? -1
      : action === 'refresh'
        ? Math.max(0, retained)
        : action === 'search'
          ? 0
          : (matchIndex + 1) % matches.length
    const current = matches[matchIndex]
    for (const c of cards) c.classList.toggle('found', c === current)
    $('matchCount').textContent = current
      ? `${matchIndex + 1} of ${matches.length}`
      : q || action === 'attention'
        ? 'No matches in view'
        : ''
    button('nextMatch').disabled = !q || !matches.length
    button('nextMatch').hidden = !q
    $('searchOutside').hidden = !q || !!matches.length || !ctx.workspace
    if (q && !current && (ctx.pic || stageFilter || blockedOnly || dueOnly || ctx.devOnly))
      $('matchCount').textContent = 'No matches with current filters'
    if (current && action !== 'refresh') {
      const board = $('ticketGrid'),
        r = current.getBoundingClientRect(),
        frame = board.getBoundingClientRect()
      if (r.left < frame.left || r.right > frame.right) board.scrollLeft += r.left - frame.left - 10
      if (action !== 'search') current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }
  field('findTicket').addEventListener('input', () => findOnBoard())
  field('findTicket').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('ticketGrid').querySelector<HTMLElement>('.found')?.click()
  })
  button('nextMatch').addEventListener('click', () => findOnBoard('next'))
  $('nextAttention').addEventListener('click', () => {
    if (field('findTicket').value) matchIndex = -1
    field('findTicket').value = ''
    findOrigin = null
    findOnBoard('attention')
  })
  // Reveal results only after a filter change. Live snapshots must not move the board.
  const lanes = $('ticketGrid')
  let previousScope = ''
  function positionLanes(scope: string, filtered: boolean, left: number) {
    if (lanes.classList.contains('priority')) {
      previousScope = ''
      return
    }
    if (scope !== previousScope && lanes.clientWidth) {
      const match =
        filtered &&
        (lanes.querySelector<HTMLElement>('.found') || lanes.querySelector<HTMLElement>('.card'))
      const col = match && match.closest<HTMLElement>('.col')
      left = col ? col.offsetLeft - (lanes.querySelector<HTMLElement>('.col')?.offsetLeft ?? 0) : 0
      previousScope = scope
    }
    lanes.scrollLeft = left
  }
  let blockedOnly = false,
    dueOnly = false,
    stageFilter = '',
    layout: 'list' | 'board' | null = null,
    boardLeft = 0
  const phoneBoard = window.matchMedia?.('(max-width:700px)')
  phoneBoard?.addEventListener?.('change', () => {
    if (ctx.canBoard && ctx.view === 'board' && !layout) renderBoard()
  })
  function setSprintView(mode: string, refresh = true) {
    if (!$('boardPane').hidden) boardLeft = $('ticketGrid').scrollLeft
    for (const button of $('sprintViews').querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    $('boardPane').hidden = mode !== 'board'
    $('reportsPane').hidden = !['today', 'insights'].includes(mode)
    $('insightMenu').hidden = $('boardReport').hidden = mode === 'today'
    $('reportsPane').classList.toggle('personal', mode === 'today')
    $('planPane').hidden = mode !== 'plan'
    if (mode === 'plan') element('planner', HTMLDetailsElement).open = true
    if (refresh && ctx.canBoard && ctx.view === 'board') ctx.workspace?.renderPanel()
    if (mode === 'board') $('ticketGrid').scrollLeft = boardLeft
  }
  $('sprintViews').onclick = (e) => {
    if (e.target instanceof HTMLElement && e.target.dataset.mode)
      setSprintView(e.target.dataset.mode)
  }
  function toggleTools(which: string, on: boolean) {
    const button = $('show' + which)
    button.setAttribute('aria-expanded', String(on))
    $(button.getAttribute('aria-controls') ?? '').hidden = !on
  }
  for (const name of ['Filters', 'More'])
    $('show' + name).onclick = () => {
      toggleTools(name, $('show' + name).getAttribute('aria-expanded') !== 'true')
      toggleTools(name === 'Filters' ? 'More' : 'Filters', false)
    }
  function resetBoardFilters() {
    ctx.pic = stageFilter = field('ownerQuery').value = ''
    ctx.devOnly = blockedOnly = dueOnly = false
    LS.set('devOnly', false)
  }
  function toggleMine() {
    const mine = mineName()
    if (!mine) {
      if (!ctx.workspace) {
        toggleTools('Filters', true)
        selectField('mobilePerson').focus()
        return
      }
      setSprintView('insights')
      if ($('myChoice').hidden || $('insightPanel').hidden)
        $('insightMenu').querySelector<HTMLElement>('[data-insight=mine]')?.click()
      $('myPerson').focus()
      return
    }
    ctx.pic = ctx.pic === mine ? '' : mine
    field('ownerQuery').value = ''
    renderBoard()
  }
  $('myPerson').addEventListener('change', () => {
    if (ctx.canBoard) renderBoard()
  })
  const boardActions = {
    toggleMine,
    toggleBlocked() {
      blockedOnly = !blockedOnly
      dueOnly = false
      renderBoard()
    },
    toggleDue() {
      dueOnly = !dueOnly
      blockedOnly = false
      renderBoard()
    },
    clear() {
      resetBoardFilters()
      renderBoard()
      $('showFilters').focus()
    },
    toggleDev() {
      ctx.devOnly = !ctx.devOnly
      if (ctx.devOnly) stageFilter = ''
      LS.set('devOnly', ctx.devOnly)
      renderBoard()
    },
    selectStage(value: string) {
      stageFilter = value
      if (stageFilter) {
        ctx.devOnly = false
        LS.set('devOnly', false)
      }
      renderBoard()
    },
    toggleLayout() {
      layout = $('ticketGrid').classList.contains('priority') ? 'board' : 'list'
      renderBoard()
    },
    create() {
      if (canEditBoard()) openT(null)
    },
    open(id: string, move: boolean) {
      openT(id)
      if (move && canEditBoard()) $('t_status').focus()
    },
    quick(id: string) {
      ctx.toolsUI?.quick(id)
    },
  }
  $('copyT').onclick = copyTickets
  $('exportT').onclick = exportTickets
  $('searchOutside').onclick = () => {
    $('globalButton').click()
    field('globalQuery').value = field('findTicket').value
    field('globalQuery').focus()
  }
  function ownerOptions() {
    const q = field('ownerQuery').value.trim().toLowerCase()
    const names = new Set([
      ...ctx.names(),
      ...ctx
        .tickets()
        .map((t) => t.pic)
        .filter((n): n is string => !!n),
    ])
    const options =
      '<option value="">Everyone</option>' +
      [...names]
        .filter((n) => n === ctx.pic || n.toLowerCase().includes(q))
        .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
        .join('')
    const select = selectField('mobilePerson')
    if (select.innerHTML !== options) select.innerHTML = options
    select.value = ctx.pic
  }
  field('ownerQuery').oninput = ownerOptions
  selectField('mobilePerson').onchange = () => {
    ctx.pic = selectField('mobilePerson').value
    renderBoard()
  }
  function renderBoard() {
    if (!ctx.canBoard) return
    const grid = $('ticketGrid'),
      focused = grid.contains(document.activeElement) ? document.activeElement : null
    const prior = focused?.matches('.moveTicket,.quickTicket')
      ? focused.parentElement?.querySelector<HTMLElement>('.card')
      : focused?.closest<HTMLElement>('.card')
    const left = grid.scrollLeft
    const found = grid.querySelector<HTMLElement>('.found')?.dataset.id
    const list = layout ? layout === 'list' : !!phoneBoard?.matches
    const mine = mineName()
    const board = selectBoard({
      tickets: ctx.tickets(),
      pic: ctx.pic,
      mine,
      stageFilter,
      devOnly: ctx.devOnly,
      blockedOnly,
      dueOnly,
      since,
      wdays,
      ago,
      pname,
      limit: ctx.limit(),
    })
    const { counts, filters, rows } = board
    $('planTab').hidden = false
    $('todayTab').hidden = !ctx.workspace
    ownerOptions()
    const message = $('boardMessage')
    message.textContent = rows.length
      ? ''
      : !counts.active
        ? 'No active tickets yet.'
        : 'No tickets match these filters.'
    grid.classList.toggle('priority', list)
    renderGrid({ ...boardActions, board, list, editable: canEditBoard(), quickEdit: !!ctx.toolsUI })
    findOnBoard('refresh', found)
    positionLanes(JSON.stringify(filters), filters.length > 0, left)
    if (prior && !prior.isConnected) {
      const next = [...grid.querySelectorAll<HTMLElement>('.card')].find(
        (c) => c.dataset.id === prior.dataset.id,
      )
      const target = focused?.matches('.quickTicket')
        ? next?.parentElement?.querySelector<HTMLElement>('.quickTicket')
        : focused?.matches('.moveTicket')
          ? next?.parentElement?.querySelector<HTMLElement>('.moveTicket')
          : next
      ;(target || next || grid).focus({ preventScroll: true })
      if (!next || next.dataset.stage !== prior.dataset.stage)
        message.textContent = next
          ? 'Ticket moved to ' + next.dataset.stage
          : 'Ticket left this view. ' + message.textContent
    }
    renderArchive()
    ctx.workspace?.renderPanel()
  }
  function stopArchive() {
    archive?.stop?.()
    archive = null
    $('closedList').replaceChildren()
    $('archiveCount').textContent = ''
    $('closedSum').textContent = 'Archive: Review, Complete, Closed'
  }
  element('archivePanel', HTMLDetailsElement).addEventListener('toggle', () => renderArchive())
  function renderArchive() {
    if (
      !element('archivePanel', HTMLDetailsElement).open ||
      !ctx.canBoard ||
      ctx.view !== 'board'
    ) {
      archiveLimit = 25
      stopArchive()
      return
    }
    if (archiveFilter !== ctx.pic) {
      archiveFilter = ctx.pic
      archiveLimit = 25
    }

    const q = field('archiveSearch').value.trim().replace(/^#/, '').toLowerCase()
    // A global text search or resolved roster name can match outside the visible window.
    const limit = q || ctx.pic ? null : archiveLimit + 1
    if (!archive || limit !== archive.limit) {
      const focusNext = archive?.focusNext
      stopArchive()
      const state: Archive = { limit, focusNext }
      archive = state
      $('archiveCount').textContent = 'Loading archive…'
      state.stop = ctx.watchTickets(
        archiveStages,
        true,
        limit,
        (rows) => {
          if (archive !== state) return
          state.rows = rows
          renderArchive()
          if (state.focusNext != null) {
            const next = $('closedList').children[state.focusNext]
            ;(next instanceof HTMLElement ? next : field('archiveSearch')).focus()
            state.focusNext = null
          }
        },
        () => {
          if (archive !== state) return
          state.rows = null
          $('closedSum').textContent = 'Archive: Review, Complete, Closed'
          $('archiveCount').textContent = 'Archive unavailable.'
          $('closedList').innerHTML =
            '<button class="btn" type="button" id="retryArchive">Retry</button>'
        },
      )
      return
    }
    if (!archive.rows) return
    const archived = archive.rows.map(ticketRow).filter((t) => !ctx.pic || t.pic === ctx.pic)
    const partial = limit !== null && archive.rows.length === limit
    const cl = q
      ? archived.filter(
          (t) => String(t.no).includes(q) || (t.title || '').toLowerCase().includes(q),
        )
      : archived
    $('archiveCount').textContent = q ? (cl.length === 1 ? '1 match' : cl.length + ' matches') : ''
    $('closedSum').textContent =
      `Archive: Review, Complete, Closed (${partial ? archiveLimit + '+' : archived.length})`
    $('closedList').innerHTML =
      cl
        .slice(0, archiveLimit)
        .map(
          (t) =>
            `<button type="button" class="crow" data-id="${esc(t.id)}">${av(t.pic)}<b>#${esc(t.no)}</b><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.title)}</span><span class="tag">${esc(t.status)}</span></button>`,
        )
        .join('') ||
      (q
        ? ''
        : '<p class="muted">Nothing archived. Set a ticket\'s stage to Review, Complete or Closed to move it here.</p>')
    if (cl.length > archiveLimit)
      $('closedList').insertAdjacentHTML(
        'beforeend',
        '<button class="btn" type="button" id="moreClosed">Show more tickets</button>',
      )
  }
  field('archiveSearch').addEventListener('input', () => {
    archiveLimit = 25
    renderArchive()
  })
  $('closedList').addEventListener('click', (e) => {
    if (!(e.target instanceof HTMLElement)) return
    if (e.target.id === 'retryArchive') {
      stopArchive()
      renderArchive()
      return
    }
    if (e.target.id === 'moreClosed') {
      const next = archiveLimit
      archiveLimit += 25
      if (archive && archive.limit !== null) archive.focusNext = next
      renderArchive()
      const item = $('closedList').children[next]
      if (archive?.limit === null && item instanceof HTMLElement) item.focus()
      return
    }
    const row = e.target instanceof Element && e.target.closest<HTMLElement>('.crow')
    if (row && row.dataset.id) openT(row.dataset.id)
  })
  let dragId: string | null = null,
    dragRevision: string | null = null
  $('ticketGrid').addEventListener('dragstart', (e) => {
    if (!canEditBoard()) return
    const c = e.target instanceof Element && e.target.closest<HTMLElement>('.card')
    if (!c) return
    tip.hidden = true
    if (!c.dataset.id || !e.dataTransfer) return
    dragId = c.dataset.id
    dragRevision = ctx.tickets().find((t) => t.id === dragId)?.revision ?? null
    c.classList.add('drag')
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', dragId)
  })
  $('ticketGrid').addEventListener('dragend', (e) => {
    dragId = null
    ;(e.target instanceof Element
      ? e.target.closest<HTMLElement>('.card')
      : null
    )?.classList.remove('drag')
    document.querySelectorAll('.col.over').forEach((c) => c.classList.remove('over'))
  })
  $('ticketGrid').addEventListener('dragover', (e) => {
    const c = e.target instanceof Element && e.target.closest<HTMLElement>('.col')
    if (!c || !dragId) return
    e.preventDefault()
    document.querySelectorAll('.col.over').forEach((x) => x !== c && x.classList.remove('over'))
    c.classList.add('over')
  })
  $('ticketGrid').addEventListener('drop', async (e) => {
    if (!canEditBoard()) return
    const c = e.target instanceof Element && e.target.closest<HTMLElement>('.col')
    if (!c || !dragId) return
    e.preventDefault()
    c.classList.remove('over')
    const t = ctx.tickets().find((x) => x.id === dragId)
    const s = c.dataset.s
    dragId = null
    if (!s || !stages.some((stage) => stage.k === s)) return
    if (!t || (t.revision ?? null) !== dragRevision) {
      saveError({ code: 'edit-conflict' })
      return
    }
    if (t.status === s) return
    const session = ctx.currentSession()
    const prev = { status: t.status, updatedOn: t.updatedOn, statusSince: t.statusSince }
    Object.assign(t, { status: s, updatedOn: today(), statusSince: today() })
    renderBoard()
    band()
    try {
      const change = await db()
        .doc('tickets/' + t.id)
        .update(
          { status: s, closed: false, updatedOn: today(), statusSince: today() },
          dragRevision,
        )
      if (session !== ctx.currentSession()) return
      offerUndo(change, `#${t.no} moved to ${slabel(s)}`)
    } catch (err) {
      if (session !== ctx.currentSession()) return
      Object.assign(t, prev)
      renderBoard()
      band()
      saveError(err)
    }
  })

  return {
    renderBoard,
    stopArchive,
    setSprintView,
    toggleTools,
    resetBoardFilters,
    lookup: (id: string) => archive?.rows?.find((t) => t.id === id),
    filters: () => ({ pic: ctx.pic, stageFilter, devOnly: ctx.devOnly, blockedOnly, dueOnly }),
    apply(v: SavedView) {
      resetBoardFilters()
      ctx.pic = v.pic
      stageFilter = v.stageFilter
      ctx.devOnly = !!v.devOnly
      blockedOnly = !!v.blockedOnly
      dueOnly = !blockedOnly && !!v.dueOnly
    },
    reset() {
      archiveLimit = 25
      archiveFilter = ''
      ctx.pic = ''
      previousScope = ''
      blockedOnly = dueOnly = false
      stageFilter = ''
      layout = null
      renderGrid(null)
      setSprintView('board', false)
      boardLeft = 0
      lanes.scrollLeft = 0
      dragId = null
      matchIndex = -1
      findOrigin = null
    },
  }
}
