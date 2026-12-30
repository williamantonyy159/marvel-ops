import { element, byId as $, field, selectField, button } from '../../shared/elements'
import { archive as ARCH, stages as STAGES } from './board'
import { errorCode } from '../../shared/auth.mts'
import type { Ticket } from '../../shared/domain.mts'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
type Doc = ReturnType<Database['doc']>
export type Change = Awaited<ReturnType<Doc['update']>>
export interface Writes {
  db: () => Pick<Database, 'doc'>
  today: () => string
  canEditBoard: () => boolean
  offerUndo: (change: Change, message: string) => void
  saveError: (error: unknown, context?: 'ticket' | null) => void
  tickets: () => Ticket[]
}
interface Options extends Writes {
  current: () => Ticket | null
  choose: (ticket: Ticket | null) => void
  lookup: (id: string) => Ticket | undefined
  owner: () => string
  people: () => { n: string }[]
  person: (name: string) => { id: string; team: string }
  ticketChoices: (ticket: Ticket | null) => void
  fd: (date: string) => string
  slabel: (stage: string) => string
  RM: string
  bind: (ticket: Ticket | null) => void
  saveDraft: () => void
  retainOffline: () => boolean
  capture: () => { finish: () => boolean } | undefined
  toast: (text: string) => void
  isPermissionDenied: (error: unknown) => boolean
}
export type TicketActions = ReturnType<typeof createEditor>
export function createEditor({
  current,
  choose,
  lookup,
  owner,
  people,
  person,
  ticketChoices,
  fd,
  slabel,
  RM,
  bind,
  saveDraft,
  retainOffline,
  capture,
  toast,
  isPermissionDenied,
  db,
  today,
  canEditBoard,
  offerUndo,
  saveError,
  tickets,
}: Options) {
  const dialog = element('tdlg', HTMLDialogElement)
  const form = element('tform', HTMLFormElement)
  const update = element('t_update', HTMLTextAreaElement)
  const tip = $('tip')
  let generation = 0
  let armTimer: ReturnType<typeof setTimeout> | undefined
  function disarm() {
    clearTimeout(armTimer)
    const del = button('tDel')
    del.dataset.armed = ''
    del.textContent = 'Delete'
  }
  const ticketTemplates: Record<string, [string, string]> = {
    dev: ['Develop ', 'Goal: \nAcceptance criteria: \nNext step: '],
    incident: ['Incident · ', 'Impact: \nFirst observed: \nMitigation: \nNext update: '],
    bug: ['Fix ', 'Steps to reproduce: \nExpected: \nActual: '],
  }
  function template() {
    const select = selectField('ticketTemplate'),
      pair = ticketTemplates[select.value]
    if (current() || !canEditBoard() || !pair) return
    if (
      (field('t_title').value || update.value) &&
      !confirm('Replace the title and check-in with this template?')
    ) {
      select.value = ''
      return
    }
    ;[field('t_title').value, update.value] = pair
    field('t_title').dispatchEvent(new Event('input', { bubbles: true }))
    field('t_title').focus()
  }
  function open(id?: string | null, latest?: Ticket) {
    tip.hidden = true
    const t = latest || (id ? lookup(id) : null) || null
    if (id && !t) return
    generation++
    disarm()
    button('tSave').disabled = false
    choose(t)
    $('ticketConflict').hidden = true
    form.reset()
    $('templateLabel').hidden = !!t || !canEditBoard()
    $('tHead').textContent = t ? '#' + t.no : 'New ticket'
    element('tLink', HTMLAnchorElement).hidden = !t
    if (t) element('tLink', HTMLAnchorElement).href = RM + encodeURIComponent(t.no)
    field('t_no').value = String(t?.no || '')
    field('t_no').readOnly = !!t
    field('t_title').value = t?.title || ''
    selectField('t_status').value = t?.status ?? STAGES[0]?.k ?? ''
    ticketChoices(t)
    const pi = people().findIndex((p) => p.n === (t?.pic || owner()))
    const radio = document.getElementById('t_pic_' + pi)
    if (radio instanceof HTMLInputElement) radio.checked = true
    update.value = t?.update || ''
    field('t_blocked').checked = !!t?.blocked
    field('t_kendala').value = t?.kendala || ''
    $('kWrap').hidden = !field('t_blocked').checked
    $('tMeta').textContent = t
      ? t.updatedOn
        ? `Last check-in ${fd(t.updatedOn)}. Saving counts as today's check-in.`
        : "No check-in yet. Saving counts as today's check-in."
      : ''
    const editable = canEditBoard()
    for (const field of form.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >('input,select,textarea'))
      field.disabled = !editable
    $('qup').hidden = button('tSave').hidden = !editable
    button('tCancel').textContent = editable ? 'Cancel' : 'Close'
    $('ticketFields').hidden = !editable
    $('ticketRead').hidden = editable
    $('ticketRead').replaceChildren()
    if (!editable && t) {
      $('tMeta').textContent = 'View only'
      const fields: [string, string][] = [
        ['Title', t.title],
        ['Stage', slabel(t.status)],
        ['Owner', t.pic || 'Unassigned'],
        ['Last check-in', t.updatedOn ? fd(t.updatedOn) : 'No check-in yet'],
        ['Latest update', t.update || '—'],
      ]
      if (t.blocked) fields.push(['Blocked', t.kendala || 'No reason provided'])
      for (const [name, value] of fields) {
        const label = document.createElement('strong'),
          text = document.createElement('div')
        label.textContent = name
        text.textContent = value
        $('ticketRead').append(label, text)
      }
    }
    button('tDel').hidden = !editable || !t
    button('tSave').textContent = t ? 'Save check-in' : 'Add ticket'
    bind(t)
    dialog.showModal()
  }
  function blocked() {
    $('kWrap').hidden = !field('t_blocked').checked
  }
  function quick(text: string) {
    if (!canEditBoard()) return
    update.value = text
    saveDraft()
  }
  function close() {
    dialog.close()
  }
  async function save() {
    const editT = current(),
      token = generation
    if (!canEditBoard()) return
    const no = field('t_no').value.replace(/\D/g, '')
    const title = field('t_title').value.trim()
    const p = document.querySelector<HTMLInputElement>('input[name=t_pic]:checked')?.value
    if (!no || !title || !p) {
      $('tMeta').textContent = 'Enter a ticket number, title and PIC.'
      return
    }
    const status = selectField('t_status').value
    const d = {
      no,
      title,
      ...(editT?.pic === p ? {} : { pic: p, team: person(p).team || '', memberId: person(p).id }),
      ...(editT?.status === status ? {} : { statusSince: today() }),
      status,
      blocked: field('t_blocked').checked,
      kendala: field('t_blocked').checked ? field('t_kendala').value.trim() : '',
      update: update.value.trim(),
      closed: ARCH.some((stage) => stage === status),
      updatedOn: today(),
    }
    if (retainOffline()) return
    const savedDraft = capture()
    const btn = button('tSave')
    btn.disabled = true
    try {
      let change: Change = undefined
      if (editT) {
        change = await db()
          .doc('tickets/' + editT.id)
          .update(d, editT.revision ?? null)
      } else {
        if (tickets().some((x) => x.id === no)) {
          toast(`#${no} is already on the board`)
          return
        }
        await db()
          .doc('tickets/' + no)
          .set({ ...d, createdOn: today() })
      }
      if (token !== generation) return
      if (savedDraft && !savedDraft.finish()) return
      dialog.close()
      if (change) offerUndo(change, `#${no} checked in`)
      else toast(`#${no} checked in · <i>fresh</i>`)
    } catch (err) {
      if (token !== generation) return
      if (!editT && errorCode(err) === 'edit-conflict')
        $('tMeta').textContent = 'Ticket number already exists. Check the board and archive.'
      else if (!editT && isPermissionDenied(err))
        toast(
          'Check your access. For a deleted ticket number, ask the reviewer to restore it from Activity.',
        )
      else saveError(err, editT ? 'ticket' : null)
    } finally {
      if (token === generation) btn.disabled = false
    }
  }
  async function remove() {
    const editT = current(),
      token = generation
    if (!canEditBoard() || !editT) return
    const b = button('tDel')
    if (b.dataset.armed !== '1') {
      b.dataset.armed = '1'
      b.textContent = 'Tap again to delete'
      armTimer = setTimeout(disarm, 3000)
      return
    }
    disarm()
    try {
      const draft = capture(),
        id = editT.id,
        change = await db()
          .doc('tickets/' + id)
          .delete(editT.revision ?? null)
      if (token !== generation || (draft && !draft.finish())) return
      close()
      offerUndo(change, 'Ticket #' + id + ' deleted')
    } catch (err) {
      if (token === generation) saveError(err, 'ticket')
    }
  }
  return {
    open,
    template,
    quick,
    blocked,
    close,
    save,
    remove,
    reset() {
      generation++
      disarm()
      close()
      form.reset()
      choose(null)
    },
  }
}
