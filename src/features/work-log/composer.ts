import { workTypes as TYPES } from '../../shared/workTypes.mts'
import { byId as $, button, element, field, selectField } from '../../shared/elements'
import type { Entry } from './entries.mts'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import type { createDrafts } from '../../shared/drafts'
type Change = Awaited<ReturnType<ReturnType<Database['doc']>['update']>>
interface ComposerOptions {
  editLog: Entry | null
  view: string
  uid: () => string | undefined
  db: () => Pick<Database, 'doc'>
  defaultOwner: () => string
  moreHistory: () => boolean
  tools: () => Pick<ReturnType<typeof createDrafts>, 'save' | 'bind' | 'capture' | 'clear'> & {
    drawClock: () => void
  }
  suggestionRows: () => Entry[]
  person: (name: string) => { id: string }
  canEditLog: () => boolean
  longQ: (l: Entry) => boolean
  handlerChoices: (entry: Entry | null) => void
  DAY: number
  H: (minutes: number) => string
  pad: (v: number) => string
  fd: (date: string) => string
  today: () => string
  toast: (message: string) => void
  esc: (value: string) => string
  digits: (value: string) => string
  offerUndo: (change: Change, message: string) => void
  saveError: (error: unknown, kind: 'log' | null) => void
  retainOffline: (kind: 'log') => boolean
  LS: { set: (key: string, value: string) => void }
}
export function createComposer(ctx: ComposerOptions) {
  const {
    suggestionRows,
    person,
    canEditLog,
    longQ,
    handlerChoices,
    DAY,
    H,
    pad,
    fd,
    today,
    toast,
    esc,
    digits,
    offerUndo,
    saveError,
    retainOffline,
    LS,
  } = ctx
  // Match only descriptions already available to this viewer.
  const description = field('l_desc'),
    options = $('descOptions'),
    duplicate = $('duplicateLog')
  const normalizeWords = (s: string) =>
    String(s || '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) || []
  const loggedAt = (l: Entry) =>
    Number(l.ts) || Date.parse(l.date + 'T' + (l.reqTime || '00:00')) || 0
  let activeOption = -1
  function descriptionMatches(value: string) {
    const terms = normalizeWords(value),
      query = terms.join(' ')
    if (terms.join('').length < 2) return []
    const matches = new Map<string, { text: string; rank: number; time: number; count: number }>()
    for (const l of suggestionRows()) {
      const words = normalizeWords(l.desc),
        key = words.join(' ')
      if (key === query || !terms.every((t) => words.some((w) => w.startsWith(t)))) continue
      const time = loggedAt(l),
        match = matches.get(key)
      if (match) {
        match.count++
        if (time > match.time) {
          match.time = time
          match.text = l.desc
        }
      } else {
        const rank = key.startsWith(query) ? 2 : key.includes(' ' + query) ? 1 : 0
        matches.set(key, { text: l.desc, rank, count: 1, time })
      }
    }
    return [...matches.values()]
      .sort((a, b) => b.rank - a.rank || b.count - a.count || b.time - a.time)
      .slice(0, 5)
  }
  function closeMatches() {
    activeOption = -1
    options.hidden = true
    options.replaceChildren()
    description.setAttribute('aria-expanded', String('false'))
    description.removeAttribute('aria-activedescendant')
  }
  function showMatches() {
    closeMatches()
    if (!canEditLog() || document.activeElement !== description) return
    for (const item of descriptionMatches(description.value)) {
      const option = document.createElement('div')
      option.id = 'descChoice' + options.childElementCount
      option.setAttribute('role', 'option')
      option.setAttribute('aria-selected', 'false')
      option.textContent = item.text
      options.append(option)
    }
    options.hidden = !options.childElementCount
    description.setAttribute('aria-expanded', String(!options.hidden))
  }
  function logEstimate() {
    const key = normalizeWords(description.value).join(' ')
    const matches =
      key && !ctx.editLog && canEditLog()
        ? suggestionRows().filter(
            (l) =>
              normalizeWords(l.desc).join(' ') === key &&
              l.minutes > 0 &&
              !longQ(l) &&
              TYPES.some((t) => t.n === l.type),
          )
        : []
    const counts = new Map<string, number>()
    for (const l of matches) counts.set(l.type, (counts.get(l.type) || 0) + 1)
    const type = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
    const durations = matches
      .filter((l) => l.type === type)
      .map((l) => Number(l.minutes))
      .sort((a, b) => a - b)
    if (!durations.length || !type) return
    const mid = Math.floor(durations.length / 2)
    return {
      type,
      minutes: Math.round(
        ((durations[mid] ?? 0) + (durations[Math.floor((durations.length - 1) / 2)] ?? 0)) / 2,
      ),
      count: durations.length,
    }
  }
  function suggestEstimate() {
    const hint = logEstimate(),
      button = $('useEstimate')
    button.hidden = !hint
    button.textContent = hint
      ? 'Use ' + hint.type + ' · ' + hint.minutes + ' min (from ' + hint.count + ' similar entries)'
      : ''
  }
  description.addEventListener('change', suggestEstimate)
  description.addEventListener('input', () => {
    $('useEstimate').hidden = true
  })
  $('useEstimate').onclick = () => {
    const hint = logEstimate()
    if (!hint) return
    field('l_type_' + TYPES.findIndex((t) => t.n === hint.type)).checked = true
    field('l_minc').value = String(hint.minutes)
    field('l_minc').dispatchEvent(new Event('input', { bubbles: true }))
    $('useEstimate').hidden = true
  }
  function acceptMatch(option?: Element | null) {
    if (!option || !canEditLog()) return
    description.value = option.textContent ?? ''
    suggestEstimate()
    draftChanged = hasEntryDetails = true
    ctx.tools().save('log')
    closeMatches()
    description.focus()
    description.setAttribute('aria-invalid', String('false'))
    $('e_desc').hidden = true
  }
  description.addEventListener('input', (e) => {
    if (!('isComposing' in e && e.isComposing)) showMatches()
  })
  description.addEventListener('compositionend', showMatches)
  description.addEventListener('blur', closeMatches)
  options.addEventListener('mousedown', (e) => e.preventDefault())
  options.addEventListener('click', (e) =>
    acceptMatch(e.target instanceof Element ? e.target.closest('[role=option]') : null),
  )
  description.addEventListener('keydown', (e) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    const arrow = e.key === 'ArrowDown' || e.key === 'ArrowUp'
    if (arrow && options.hidden) showMatches()
    if (options.hidden) return
    if (e.key === 'Escape') {
      e.preventDefault()
      closeMatches()
      return
    }
    if (e.key === 'Enter' && activeOption >= 0) {
      e.preventDefault()
      acceptMatch(options.children[activeOption])
      return
    }
    if (!arrow) return
    e.preventDefault()
    const items = options.children,
      n = items.length
    if (activeOption >= 0) items[activeOption]?.setAttribute('aria-selected', 'false')
    activeOption =
      e.key === 'ArrowDown' ? (activeOption + 1) % n : activeOption <= 0 ? n - 1 : activeOption - 1
    const option = items[activeOption]
    if (!option) return
    option.setAttribute('aria-selected', 'true')
    description.setAttribute('aria-activedescendant', option.id)
    option.scrollIntoView({ block: 'nearest' })
  })
  function previousLog() {
    const by = document.querySelector<HTMLInputElement>('input[name=l_by]:checked')?.value
    if (!by || ctx.editLog || !canEditLog()) return null
    let previous = null
    for (const l of suggestionRows()) {
      if (l.by === by && l.desc && (!previous || loggedAt(l) > loggedAt(previous))) previous = l
    }
    return previous
  }
  function syncDuplicate() {
    const previous = previousLog()
    $('moreHistory').hidden = !canEditLog() || !ctx.moreHistory()
    duplicate.hidden = !previous
    const templates = element('recentTemplates', HTMLDetailsElement),
      rows = $('templateRows')
    templates.hidden = !previous
    if (!previous) {
      templates.open = false
      rows.replaceChildren()
    } else if (templates.open) renderTemplates()
    duplicate.title = previous ? 'Reuse ' + previous.by + '’s last entry: ' + previous.desc : ''
  }
  $('byChips').addEventListener('change', syncDuplicate)
  function renderTemplates() {
    const selected = previousLog(),
      rows = $('templateRows')
    rows.replaceChildren()
    if (!selected) return
    const seen = new Set()
    const recent = suggestionRows()
      .filter((l) => l.by === selected.by && l.desc)
      .sort((a, b) => loggedAt(b) - loggedAt(a))
    for (const l of recent) {
      const key = JSON.stringify([l.desc.trim().toLowerCase(), l.type, l.reqBy])
      if (seen.has(key)) continue
      seen.add(key)
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'workRow'
      b.textContent = [l.desc, l.reqBy, l.type].filter(Boolean).join(' · ')
      b.onclick = () => reuseLog(l)
      rows.append(b)
      if (seen.size === 5) break
    }
  }
  element('recentTemplates', HTMLDetailsElement).ontoggle = () => {
    if (element('recentTemplates', HTMLDetailsElement).open) renderTemplates()
  }
  duplicate.addEventListener('click', () => reuseLog(previousLog()))
  function reuseLog(previous: Entry | null, copyRow = false) {
    if (!canEditLog() || !previous || (!copyRow && previousLog()?.by !== previous.by)) return
    if (copyRow && ctx.editLog) {
      toast('Finish editing before duplicating a log.')
      return
    }
    if ($('logDraft').querySelector('[data-recover]') && !$('logDraft').hidden) {
      toast('Restore or discard your saved draft first.')
      return
    }
    if (!previous || button('logBtn').disabled) return
    if (hasEntryDetails && !confirm('Replace the current draft with “' + previous.desc + '”?'))
      return
    resetComposer()
    const handler = document.getElementById('l_by_' + person(previous.by).id)
    if (handler instanceof HTMLInputElement) handler.checked = true
    else
      document
        .querySelectorAll<HTMLInputElement>('input[name=l_by]')
        .forEach((r) => (r.checked = false))
    description.value = previous.desc
    openForm(true)
    if (copyRow) {
      field('l_minc').value = String(previous.minutes || '')
      minRead()
    } else suggestEstimate()
    field('l_req').value = previous.reqBy || ''
    const type = TYPES.findIndex((t) => t.n === previous.type)
    if (type >= 0) field('l_type_' + type).checked = true
    draftChanged = hasEntryDetails = true
    ctx.tools().save('log')
    syncDuplicate()
    description.focus()
    element('recentTemplates', HTMLDetailsElement).open = false
    description.select()
  }
  function resetComposer(entry: Entry | null = null) {
    generation++
    disarm()
    button('logBtn').disabled = false
    $('useEstimate').hidden = true
    $('logConflict').hidden = true
    closeMatches()
    draftChanged = hasEntryDetails = false
    const by = entry ? entry.by : ctx.defaultOwner()
    $('rememberByLabel').hidden = !!entry
    element('logf', HTMLFormElement).reset()
    handlerChoices(entry)
    const selected = by && document.getElementById('l_by_' + (person(by).id || by))
    if (selected instanceof HTMLInputElement) selected.checked = true
    field('l_date').value = today()
    const n = new Date()
    field('l_time').value = pad(n.getHours()) + ':' + pad(n.getMinutes())
    ctx.editLog = null
    element('logf', HTMLFormElement).classList.remove('editing')
    $('cTitle').textContent = 'Log work'
    $('cSub').textContent = ''
    button('logBtn').textContent = 'Save entry'
    $('cancelEdit').hidden = true
    button('delLog').hidden = true
    minRead()
    formErr([])
    markEditing()
    syncDuplicate()
    if (!entry) ctx.tools().bind('log')
  }
  function markEditing() {
    document
      .querySelectorAll<HTMLElement>('.log tr.e')
      .forEach((r) => r.classList.toggle('now', r.dataset.id === ctx.editLog?.id))
  }
  let draftChanged = false,
    hasEntryDetails = false
  const splitLog = window.matchMedia?.('(min-width:1001px)')
  splitLog?.addEventListener?.('change', () => {
    if (
      !ctx.editLog &&
      !draftChanged &&
      !element('logf', HTMLFormElement).contains(document.activeElement)
    )
      openForm(splitLog.matches)
  })
  element('logf', HTMLFormElement).addEventListener('input', (e) => {
    draftChanged = true
    if (!(e.target instanceof HTMLInputElement) || e.target.name !== 'l_by') hasEntryDetails = true
  })
  function placeClock() {
    const clock = $('workClock')
    const inside =
      element('logf', HTMLFormElement).classList.contains('open') ||
      ($('clockReset').hidden && $('resumeLog').hidden)
    if (inside && clock.parentElement !== element('logf', HTMLFormElement)) $('cSub').after(clock)
    if (!inside && clock.parentElement === element('logf', HTMLFormElement))
      $('unplBody').before(clock)
  }
  new MutationObserver(placeClock).observe($('workClock'), {
    attributes: true,
    attributeFilter: ['hidden'],
    subtree: true,
  })
  function openForm(on: boolean) {
    element('logf', HTMLFormElement).classList.toggle('open', on)
    placeClock()
    ctx.tools().drawClock()
    $('openLog').setAttribute('aria-expanded', String(on))
    $('openLog').hidden = on || !canEditLog()
    $('openLog').textContent = ctx.editLog
      ? 'Resume edit'
      : draftChanged
        ? 'Resume draft'
        : 'Log work'
  }
  function foldComposer() {
    openForm(false)
    $('openLog').focus()
  }
  $('foldLog').addEventListener('click', foldComposer)
  element('logf', HTMLFormElement).addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
      e.preventDefault()
      foldComposer()
    }
  })
  function formErr(miss: string[]) {
    for (const k of ['desc', 'by', 'type', 'min']) $('e_' + k).hidden = !miss.includes(k)
    field('l_desc').setAttribute('aria-invalid', String(miss.includes('desc')))
    field('l_minc').setAttribute('aria-invalid', String(miss.includes('min')))
  }
  $('openLog').addEventListener('click', () => {
    if (!canEditLog()) return
    openForm(true)
    field('l_desc').focus()
  })
  function getMin() {
    const c = parseInt(field('l_minc').value, 10)
    if (c > 0) return c
    const r = document.querySelector<HTMLInputElement>('input[name=l_min]:checked')
    return r ? +r.value : 0
  }
  function minRead() {
    const m = getMin()
    $('minRead').textContent = m ? `= ${H(m)}${m > DAY ? ' · more than one working day' : ''}` : ''
  }
  field('l_minc').addEventListener('input', () => {
    if (field('l_minc').value)
      document
        .querySelectorAll<HTMLInputElement>('input[name=l_min]')
        .forEach((r) => (r.checked = false))
    minRead()
  })
  $('minChips').addEventListener('change', () => {
    field('l_minc').value = ''
    minRead()
  })

  function editEntry(l: Entry) {
    if (!canEditLog() || button('logBtn').disabled) return
    if (ctx.editLog?.id === l.id) {
      openForm(true)
      field('l_desc').focus()
      return
    }
    if (
      draftChanged &&
      !confirm(
        'Leave this form and edit the selected entry? Only drafts saved on this device can be recovered.',
      )
    )
      return
    resetComposer(l)
    ctx.editLog = l
    syncDuplicate()
    const ti = TYPES.findIndex((t) => t.n === l.type)
    if (ti >= 0) field('l_type_' + ti).checked = true
    field('l_desc').value = l.desc || ''
    const preset = document.getElementById('l_min_' + l.minutes)
    if (preset instanceof HTMLInputElement) preset.checked = true
    else field('l_minc').value = String(l.minutes || '')
    field('l_ticket').value = l.ticket || ''
    field('l_req').value = l.reqBy || ''
    field('l_time').value = l.reqTime || ''
    field('l_urg').checked = !!l.urgent
    field(l.status === 'In progress' ? 'l_st_1' : 'l_st_0').checked = true
    field('l_date').value = l.date || today()
    field('l_delayed').value = l.delayed || ''
    field('l_sp').value = String(l.sp ?? '')
    selectField('l_fix').value = l.appFix || ''
    element('l_notes', HTMLTextAreaElement).value = l.notes || ''
    element('more', HTMLDetailsElement).open = !!(l.delayed || l.notes || l.sp || l.appFix)
    openForm(true)
    markEditing()
    element('logf', HTMLFormElement).classList.add('editing')
    $('cTitle').textContent = 'Editing entry'
    $('cSub').textContent = `Logged ${fd(l.date)} by ${l.by}`
    button('logBtn').textContent = 'Save changes'
    $('cancelEdit').hidden = false
    button('delLog').hidden = false
    minRead()
    ctx.tools().bind('log')
    element('logf', HTMLFormElement).scrollIntoView({ block: 'start' })
    field('l_desc').focus({ preventScroll: true })
  }
  // after an edit, go back to the row it started from
  function leaveEdit(id?: string) {
    resetComposer()
    openForm(!!splitLog?.matches)
    if (!id) ($('openLog').hidden ? field('l_desc') : $('openLog')).focus()
    setTimeout(() => {
      const r = id && document.querySelector(`.log tr[data-id="${CSS.escape(id)}"]`)
      if (r) {
        r.scrollIntoView({ block: 'center' })
        r.querySelector<HTMLElement>('.d')?.focus({ preventScroll: true })
      }
    }, 30)
  }
  $('cancelEdit').addEventListener('click', () => {
    ctx.tools().clear('log')
    leaveEdit(ctx.editLog?.id)
  })
  let generation = 0
  let armed: ReturnType<typeof setTimeout> | undefined
  function disarm() {
    clearTimeout(armed)
    const b = button('delLog')
    b.dataset.armed = ''
    b.textContent = 'Delete'
  }
  button('delLog').addEventListener('click', async () => {
    const item = ctx.editLog,
      token = generation
    if (!canEditLog() || !item || button('logBtn').disabled) return
    const b = button('delLog')
    if (b.dataset.armed !== '1') {
      b.dataset.armed = '1'
      b.textContent = 'Tap again to delete'
      armed = setTimeout(disarm, 3000)
      return
    }
    disarm()
    const draft = ctx.tools().capture('log')
    try {
      const change = await ctx
        .db()
        .doc('unplanned/' + item.id)
        .delete(item.revision ?? null)
      if (token !== generation || !draft.finish()) return
      offerUndo(change, 'Deleted · ' + item.desc.slice(0, 60))
      leaveEdit()
    } catch (err) {
      if (token === generation) saveError(err, 'log')
    }
  })
  element('logf', HTMLFormElement).addEventListener('submit', async (e) => {
    e.preventDefault()
    if (!canEditLog() || button('logBtn').disabled) return
    const token = generation
    const by = document.querySelector<HTMLInputElement>('input[name=l_by]:checked')?.value,
      type = document.querySelector<HTMLInputElement>('input[name=l_type]:checked')?.value,
      desc = field('l_desc').value.trim(),
      minutes = getMin()
    const miss = [!desc && 'desc', !by && 'by', !type && 'type', !minutes && 'min'].filter(
      (v): v is string => !!v,
    )
    formErr(miss)
    if (!desc || !by || !type || !minutes) {
      const target = !desc
        ? description
        : !by
          ? $('byChips').querySelector('input')
          : !type
            ? field('l_type_0')
            : field('l_minc')
      ;(target ?? description).focus()
      return
    }
    if (!element('logf', HTMLFormElement).checkValidity()) {
      element('more', HTMLDetailsElement).open = true
      element('logf', HTMLFormElement).reportValidity()
      return
    }
    const sp = parseFloat(field('l_sp').value)
    const d = {
      date: field('l_date').value || today(),
      type,
      desc,
      minutes,
      ticket: digits(field('l_ticket').value),
      reqBy: field('l_req').value.trim(),
      reqTime: field('l_time').value,
      urgent: field('l_urg').checked,
      status: document.querySelector<HTMLInputElement>('input[name=l_st]:checked')?.value || 'Done',
      delayed: digits(field('l_delayed').value),
      sp: isNaN(sp) ? null : sp,
      appFix: selectField('l_fix').value,
      notes: element('l_notes', HTMLTextAreaElement).value.trim(),
    }
    const owner = { by, memberId: person(by).id }
    const rememberUid = !ctx.editLog && field('rememberBy').checked ? ctx.uid() : null
    if (retainOffline('log')) return
    const savedDraft = ctx.tools().capture('log')
    const btn = button('logBtn')
    btn.disabled = true
    try {
      if (ctx.editLog) {
        const id = ctx.editLog.id,
          change = await ctx
            .db()
            .doc('unplanned/' + id)
            .update(
              {
                ...d,
                ...(ctx.editLog.by === by ? {} : owner),
                ...(ctx.editLog.minutes === minutes ? {} : { longOk: false }),
              },
              ctx.editLog.revision ?? null,
            )
        if (token !== generation || !savedDraft.finish()) return
        offerUndo(change, 'Updated · ' + desc.slice(0, 48) + ' · ' + H(minutes))
        leaveEdit(id)
      } else {
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
        await ctx
          .db()
          .doc('unplanned/' + id)
          .set({ ...d, ...owner, ts: Date.now() })
        if (token !== generation || !savedDraft.finish()) return
        if (rememberUid && rememberUid === ctx.uid()) LS.set('by.' + rememberUid, person(by).id)
        toast(`<i>+${H(minutes)}</i> logged for ${esc(by)}`)
        resetComposer()
        const expanded = element('logf', HTMLFormElement).classList.contains('open')
        openForm(expanded)
        if (expanded && ctx.view === 'unplanned' && canEditLog()) {
          element('logf', HTMLFormElement).scrollTop = 0
          field('l_desc').focus()
        }
      }
    } catch (err) {
      if (token === generation) saveError(err, ctx.editLog ? 'log' : null)
    } finally {
      if (token === generation) btn.disabled = false
      ctx.tools().drawClock()
    }
  })

  return {
    description,
    closeMatches,
    showMatches,
    syncDuplicate,
    reuseLog,
    resetComposer,
    markEditing,
    splitLog,
    openForm,
    getMin,
    editEntry,
    leaveEdit,
    restored() {
      draftChanged = hasEntryDetails = true
      minRead()
      syncDuplicate()
      formErr([])
      openForm(true)
      element('more', HTMLDetailsElement).open = true
    },
  }
}
