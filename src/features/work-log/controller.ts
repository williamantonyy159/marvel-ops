import { byId as $, field, selectField } from '../../shared/elements'
import { filteredEntries, type Entry, type Filters } from './entries.mts'
import { renderEntries } from './EntryList'
import type { createComposer } from './composer'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'

interface Options {
  state: () => {
    ready: boolean
    editable: boolean
    view: string
    logs: Entry[]
    editing: string | undefined
    scope: object | null
  }
  range: () => Pick<Filters, 'from' | 'to' | 'drill' | 'excluded'>
  clearDrill: () => void
  composer: Pick<ReturnType<typeof createComposer>, 'editEntry' | 'reuseLog' | 'markEditing'>
  db: () => Pick<Database, 'doc'>
  offerUndo: (
    change: Awaited<ReturnType<ReturnType<Database['doc']>['update']>>,
    message: string,
  ) => void
  saveError: (err: unknown) => void
  suggestionRows: () => Entry[]
  today: () => string
  hours: (m: number) => string
  dateLabel: (date: string) => string
  color: (type: string) => string
  link: string
}
export function createLogList({
  state,
  range,
  clearDrill,
  composer,
  db,
  offerUndo,
  saveError,
  suggestionRows,
  today,
  hours,
  dateLabel,
  color,
  link,
}: Options) {
  let shown = 25
  const query = field('l_q'),
    by = selectField('l_fby'),
    type = selectField('l_fty'),
    status = selectField('l_fst')
  function filters(): Filters {
    return { ...range(), query: query.value, by: by.value, type: type.value, status: status.value }
  }
  function filteredLogs(source = state().logs) {
    return filteredEntries(source, filters())
  }
  function resetPage() {
    shown = 25
  }
  function clearFilters() {
    for (const control of [query, by, type, status]) control.value = ''
    resetPage()
  }
  function clear(all: boolean) {
    if (all) clearFilters()
    clearDrill()
    resetPage()
    renderLog()
    query.focus()
  }
  function page(more: boolean) {
    shown = more ? shown + 25 : 25
    renderLog()
    if (!more) $('logList').scrollIntoView({ block: 'start' })
  }
  function open(entry: Entry, duplicate: boolean) {
    const current = state()
    if (!current.editable || !current.logs.includes(entry)) return
    if (duplicate) composer.reuseLog(entry, true)
    else composer.editEntry(entry)
  }
  function renderLog() {
    const { ready, editable, logs, editing } = state()
    if (!ready) return
    for (const button of $('band').querySelectorAll<HTMLElement>('[data-kind]')) {
      button.setAttribute('aria-pressed', String(button.dataset.kind === type.value))
    }
    const requesters = [
      ...new Set(
        suggestionRows()
          .map((l) => l.reqBy?.trim())
          .filter((s): s is string => !!s),
      ),
    ].sort()
    $('reqList').replaceChildren(
      ...requesters.map((value) => {
        const option = document.createElement('option')
        option.value = value
        return option
      }),
    )
    const selected = filters(),
      count = [by, type, status].filter((control) => control.value).length
    $('logOptions').textContent = count ? `Filters (${count}) & export` : 'Filters & export'
    renderEntries({
      entries: filteredEntries(logs, selected),
      filters: selected,
      shown,
      editable,
      editing,
      today: today(),
      hours,
      dateLabel,
      color,
      link,
      open,
      clear,
      page,
    })
    composer.markEditing()
  }
  for (const control of [query, by, type, status]) {
    control.addEventListener(control === query ? 'input' : 'change', () => {
      resetPage()
      renderLog()
    })
  }
  const options = $('logOptions')
  options.addEventListener('click', () =>
    options.setAttribute('aria-expanded', String(options.getAttribute('aria-expanded') !== 'true')),
  )
  $('band').addEventListener('click', async (event) => {
    const { editable, logs, scope, view } = state()
    if (!editable || !(event.target instanceof Element)) return
    const target = event.target.closest<HTMLElement>('[data-ok],.wl')
    if (!target) return
    const { ok, log } = target.dataset
    const row = logs.find((entry) => entry.id === (ok ?? log))
    if (!row) return
    if (ok) {
      try {
        const change = await db()
          .doc('unplanned/' + row.id)
          .update({ longOk: true }, row.revision ?? null)
        if (scope === state().scope) offerUndo(change, 'Entry included in totals')
      } catch (error) {
        if (scope === state().scope) saveError(error)
      }
      return
    }
    if (view !== 'unplanned') location.hash = 'unplanned'
    setTimeout(() => {
      if (scope === state().scope && state().view === 'unplanned') open(row, false)
    }, 60)
  })
  return { renderLog, filteredLogs, resetPage, clearFilters }
}
