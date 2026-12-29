import { byId as $, field } from './elements'
import { prefixFor, ttl, parseDraft, read, write, type Draft } from './workStorage.mts'
const kinds = ['ticket', 'log'] as const
type Kind = (typeof kinds)[number]
type Item = { id: string; revision?: string }
interface Binding {
  key: string
  revision: string | null
  pending?: Draft | null
  data?: Draft
  dirty?: boolean
  ok?: boolean
}
export interface DraftOptions {
  state: () => {
    uid: string | undefined
    project: string | undefined
    ticket: boolean
    log: boolean
    editLog: Item | null
    editT: Item | null
  }
  person: (name?: string) => { id?: string }
  openForm: (open: boolean) => void
  openT: (id: null) => void
  restored: (kind: Kind) => void
  discard: (kind: Kind) => void
}
function control(id: string) {
  const node = $(id)
  if (
    node instanceof HTMLInputElement ||
    node instanceof HTMLSelectElement ||
    node instanceof HTMLTextAreaElement
  )
    return node
  throw Error('Missing draft control ' + id)
}
export function createDrafts({ state, person, openForm, openT, restored, discard }: DraftOptions) {
  const forms = { log: $('logf'), ticket: $('tform') }
  const bound: Partial<Record<Kind, Binding>> = {}
  let activePrefix = ''
  // Also expire drafts for records that are never reopened.
  function expireDrafts() {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('mops.work.') && key.includes('.draft.')) read(key)
      }
    } catch {} // Storage can be blocked by the browser.
  }
  const prefix = () => prefixFor(state().project, state().uid)
  const record = (kind: Kind) => (kind === 'ticket' ? state().editT : state().editLog)
  const draftKey = (kind: Kind, item: Item | null) =>
    prefix() + 'draft.' + kind + '.' + (item ? 'id.' + item.id : 'new')
  function readDraft(key: string) {
    return parseDraft(read(key))
  }
  function hints() {
    const { ticket, log, editLog } = state()
    $('resumeTicket').hidden = !ticket || !readDraft(draftKey('ticket', null))
    $('resumeLog').hidden =
      !log || !!editLog || !!bound.log?.dirty || !readDraft(draftKey('log', null))
  }
  const fields = {
    log: [
      'l_desc',
      'l_minc',
      'l_ticket',
      'l_req',
      'l_time',
      'l_urg',
      'l_date',
      'l_delayed',
      'l_sp',
      'l_fix',
      'l_notes',
    ],
    ticket: ['t_title', 't_status', 't_update', 't_blocked', 't_kendala'],
  }
  const radios = { log: ['l_by', 'l_type', 'l_min', 'l_st'], ticket: ['t_pic'] }
  function values(kind: Kind) {
    const data: Draft['values'] = {}
    for (const id of fields[kind]) {
      const input = control(id)
      data[id] =
        input instanceof HTMLInputElement && input.type === 'checkbox' ? input.checked : input.value
    }
    if (kind === 'ticket' && !record(kind)) data.t_no = field('t_no').value
    for (const name of radios[kind]) {
      const value = forms[kind].querySelector<HTMLInputElement>(
        'input[name=' + name + ']:checked',
      )?.value
      data[name] = name === 't_pic' || name === 'l_by' ? person(value).id || value : value
    }
    return data
  }
  function valid(kind: Kind) {
    const item = record(kind)
    return !!prefix() && state()[kind] && bound[kind]?.key === draftKey(kind, item)
  }
  function notice(kind: Kind, message: string, action?: string) {
    const box = $(kind + 'Draft')
    box.hidden = false
    const label = document.createElement('span')
    label.setAttribute('role', 'status')
    label.textContent = message
    box.replaceChildren(label)
    function add(text: string, key: string) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'lk'
      button.dataset[key] = ''
      button.textContent = text
      box.append(button)
    }
    if (action) add(action, 'recover')
    add('Discard draft', 'discard')
  }
  function bind(kind: Kind) {
    const box = $(kind + 'Draft')
    box.hidden = true
    box.replaceChildren()
    delete bound[kind]
    if (!prefix() || !state()[kind]) return

    const item = record(kind)
    const current: Binding = (bound[kind] = {
      key: draftKey(kind, item),
      revision: item?.revision ?? null,
    })
    const data = readDraft(current.key)
    if (data?.values) {
      current.pending = data
      const stale = data.revision !== current.revision
      notice(
        kind,
        stale
          ? 'Record changed since this draft. Review it before editing.'
          : 'Unsaved draft on this device · ' + new Date(data.at).toLocaleString(),
        stale ? 'View draft' : 'Restore',
      )
    }
    hints()
  }
  function save(kind: Kind) {
    if (!valid(kind)) return false
    const current = bound[kind]
    if (!current) return false
    const now = Date.now()
    const data = { at: now, expires: now + ttl, revision: current.revision, values: values(kind) }
    current.pending = null
    current.dirty = true
    current.data = data
    const ok = write(current.key, data)
    if (current.ok !== ok)
      notice(
        kind,
        ok
          ? 'Draft saved on this device for 24 hours.'
          : 'Browser storage unavailable. Keep this form open.',
      )
    current.ok = ok
    hints()
    return ok
  }
  function clear(kind: Kind) {
    if (!valid(kind)) return
    const current = bound[kind]
    if (!current) return false
    write(current.key, null)
    current.dirty = false
    current.pending = null
    delete current.ok
    $(kind + 'Draft').hidden = true
    hints()
  }
  function capture(kind: Kind) {
    const current = bound[kind],
      data = current?.data || current?.pending
    return {
      finish() {
        if (!current) return true
        if (current.data === data || current.pending === data) {
          const stored = readDraft(current.key)
          if (
            !stored ||
            (stored.at === data?.at &&
              JSON.stringify(stored.values) === JSON.stringify(data.values))
          )
            write(current.key, null)
        }
        if (current !== bound[kind] || !valid(kind)) return false
        if (current.data && current.data !== data) {
          notice(kind, 'Earlier changes saved. Newer edits remain in this draft.')
          return false
        }
        $(kind + 'Draft').hidden = true
        current.dirty = false
        current.pending = null
        hints()
        return true
      },
    }
  }
  function recover(kind: Kind) {
    const current = bound[kind]
    if (!current) return false
    if (!valid(kind) || !current?.pending) return
    const data = current.pending
    if (data.expires <= Date.now()) {
      bind(kind)
      return
    }
    if (data.revision !== current.revision) {
      const box = $(kind + 'Draft')
      let copy = box.querySelector('textarea')
      if (!copy) {
        copy = document.createElement('textarea')
        copy.className = 'in'
        copy.readOnly = true
        copy.rows = 6
        copy.setAttribute('aria-label', 'Previous draft for copying')
        copy.value = Object.entries(data.values)
          .map(([k, v]) => k.replace(/^[lt]_/, '') + ' · ' + v)
          .join('\n')
        box.append(copy)
      }
      copy.focus()
      return
    }
    for (const id of fields[kind]) {
      const input = control(id)
      if (input instanceof HTMLInputElement && input.type === 'checkbox')
        input.checked = !!data.values[id]
      else input.value = String(data.values[id] ?? '')
    }
    if (kind === 'ticket' && !record(kind)) field('t_no').value = String(data.values.t_no || '')
    for (const name of radios[kind]) {
      for (const input of forms[kind].querySelectorAll<HTMLInputElement>(
        'input[name=' + name + ']',
      )) {
        const value =
          name === 't_pic' || name === 'l_by' ? person(input.value).id || input.value : input.value
        input.checked = value === data.values[name]
      }
    }
    restored(kind)
    save(kind)
  }
  for (const kind of kinds) {
    const form = forms[kind]
    for (const event of ['input', 'change'])
      form.addEventListener(event, (e) => {
        if (
          !(e.target instanceof HTMLElement) ||
          e.target.id === 'rememberBy' ||
          e.target.closest('.localDraft')
        )
          return
        save(kind)
      })
    $(kind + 'Draft').onclick = (e) => {
      if (!(e.target instanceof HTMLElement)) return
      if (e.target.hasAttribute('data-recover')) recover(kind)
      if (
        e.target.hasAttribute('data-discard') &&
        valid(kind) &&
        confirm('Discard this local draft?')
      ) {
        const dirty = bound[kind]?.dirty
        clear(kind)
        if (dirty) discard(kind)
      }
    }
  }
  $('resumeTicket').onclick = () => {
    if (state().ticket) {
      openT(null)
      recover('ticket')
    }
  }
  $('resumeLog').onclick = () => {
    if (state().log && !state().editLog) {
      openForm(true)
      recover('log')
      $('l_desc').focus()
    }
  }

  function sync() {
    if (activePrefix !== prefix()) {
      activePrefix = prefix()
      expireDrafts()
    }
    if (state().log) {
      if (!valid('log')) bind('log')
    } else delete bound.log
    if (!state().ticket) delete bound.ticket
    hints()
  }
  function reset() {
    activePrefix = ''
    for (const kind of kinds) {
      delete bound[kind]
      $(kind + 'Draft').hidden = true
      $(kind + 'Draft').replaceChildren()
    }
  }
  return {
    sync,
    reset,
    save,
    clear,
    capture,
    bind,
    prefix,
    valid,
    pending: () => !!bound.log?.pending,
    stored: () => bound.log?.ok === true,
  }
}
