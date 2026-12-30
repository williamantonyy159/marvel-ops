import type { Ticket } from '../../shared/domain.mts'
import type { Database } from '../../infrastructure/firebase/firebaseDb.mts'
import { errorCode } from '../../shared/auth.mts'
import { byId as $, element, button, field, selectField } from '../../shared/elements'
import { showBulk } from './BulkList'
type Patch = { -readonly [K in keyof Ticket]?: Ticket[K] }
interface Options {
  esc: (v: unknown) => string
  LS: { get: (k: string, d: boolean) => boolean; set: (k: string, v: boolean) => void }
  today: () => string
  offerUndo: (change: unknown, message: string) => void
  ARCH: readonly string[]
  toast: (s: string) => void
  state: () => {
    ticket: boolean
    board: boolean | null
    db: Database
    uid: string | undefined
    tickets: Ticket[]
    people: { active: boolean; id: string; n: string; team: string }[]
  }
}
export function createBulk({ esc, LS, today, offerUndo, ARCH, toast, state }: Options) {
  const bulk = element('bulkDialog', HTMLDialogElement),
    list = $('bulkList'),
    apply = button('bulkApply')
  let session: { rows: Ticket[]; single: boolean; saving?: boolean } | null = null
  function selected() {
    const rows = session?.rows ?? []
    return [...list.querySelectorAll<HTMLInputElement>('input:checked')]
      .map((el) => rows[+el.value])
      .filter((t) => t !== undefined)
  }
  function updateSelection() {
    if (!session || session.saving) return
    const count = selected().length
    $('bulkCount').textContent = count + ' of ' + session.rows.length
    field('bulkAll').checked = count > 0 && count === session.rows.length
    field('bulkAll').indeterminate = count > 0 && count < session.rows.length
    const action = session.single && selectField('blockAction').value
    $('reasonField').hidden = action !== 'block'
    apply.disabled =
      !count ||
      (action === 'block' && !field('blockReason').value.trim()) ||
      !(
        action ||
        selectField('bulkStage').value ||
        selectField('bulkOwner').value ||
        field('bulkNote').value.trim()
      )
    $('bulkResult').textContent =
      'Blocker changes, stage moves and notes count as check-ins. Reassignment alone keeps the check-in date.'
  }
  function closeBulk() {
    session = null
    bulk.close()
    showBulk(null)
    element('bulkForm', HTMLFormElement).reset()
    $('bulkResult').textContent = ''
    selectField('bulkOwner').replaceChildren()
    selectField('bulkStage').replaceChildren()
  }
  $('bulkOpen').onclick = () => openChanges()
  function openChanges(id?: string) {
    const { ticket, tickets, people } = state()
    if (!ticket || session?.saving) return
    const byId = new Map(tickets.map((t) => [t.id, t]))
    const rows = id
      ? [byId.get(id)].filter((t) => !!t)
      : [...$('ticketGrid').querySelectorAll<HTMLElement>('.card')]
          .map((c) => byId.get(c.dataset.id ?? ''))
          .filter((t) => !!t)
    if (!rows[0]) {
      toast('No visible tickets to edit')
      return
    }
    session = { rows, single: !!id }
    $('quickBlock').hidden = !id
    $('bulkTitle').textContent = id ? 'Quick edit #' + rows[0].no : 'Bulk edit tickets'
    field('bulkAll').parentElement!.hidden = !!id
    list.hidden = !!id
    for (const control of element('bulkForm', HTMLFormElement).querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLButtonElement
    >('input,select,button'))
      control.disabled = false
    element('bulkForm', HTMLFormElement).reset()
    selectField('bulkOwner').innerHTML =
      '<option value="">Keep owner</option>' +
      people
        .filter((p) => p.active)
        .map((p) => `<option value="${esc(p.id)}">${esc(p.n)}</option>`)
        .join('')
    selectField('bulkStage').innerHTML =
      '<option value="">Keep stage</option>' + $('t_status').innerHTML
    selectField('bulkStage').value = ''
    showBulk(rows)
    if (id) {
      list.querySelector('input')!.checked = true
      field('blockReason').value = rows[0].kendala || ''
      selectField('blockAction').options[0]!.textContent = rows[0].blocked
        ? 'Blocked · keep current'
        : 'Not blocked · keep current'
    }
    updateSelection()
    bulk.showModal()
  }
  $('bulkClose').onclick = closeBulk
  $('dismissBulk').onclick = () => {
    $('bulkReport').hidden = true
  }
  bulk.oncancel = (e) => {
    if (session?.saving) e.preventDefault()
  }
  bulk.onclose = () => {
    if (!bulk.open && session) closeBulk()
  }
  field('bulkAll').onchange = () => {
    list.querySelectorAll('input').forEach((i) => (i.checked = field('bulkAll').checked))
    updateSelection()
  }
  element('bulkForm', HTMLFormElement).oninput = (e) => {
    if (e.target !== field('bulkAll')) updateSelection()
  }
  element('bulkForm', HTMLFormElement).onchange = updateSelection
  element('bulkForm', HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault()
    if (!state().ticket || !session || session.saving || apply.disabled) return
    const current = session,
      { db, people } = state()
    const owner = people.find((p) => p.active && p.id === selectField('bulkOwner').value)
    const stage = selectField('bulkStage').value,
      note = field('bulkNote').value.trim()
    const result = $('bulkResult')
    if (selectField('bulkOwner').value && !owner) {
      result.textContent = 'Owner unavailable. Reopen Bulk edit.'
      return
    }
    const blocker = current.single && selectField('blockAction').value
    const reason = field('blockReason').value.trim()
    if (blocker === 'block' && !reason) return
    const jobs: { t: Ticket; patch: Patch }[] = []
    for (const t of selected()) {
      const patch: Patch = {}
      if (owner && owner.n !== t.pic)
        Object.assign(patch, { pic: owner.n, memberId: owner.id, team: owner.team })
      if (stage && stage !== t.status)
        Object.assign(patch, { status: stage, statusSince: today(), closed: ARCH.includes(stage) })
      if (note) {
        patch.update = [t.update, note].filter((t) => !!t).join('\n')
        if (patch.update.length > 10000) {
          result.textContent = 'Update too long for #' + t.no + '. Shorten the note.'
          return
        }
      }
      if (blocker === 'block' && (!t.blocked || reason !== t.kendala))
        Object.assign(patch, { blocked: true, kendala: reason })
      if (blocker === 'clear' && t.blocked) Object.assign(patch, { blocked: false, kendala: '' })
      if (patch.status || note || 'blocked' in patch) patch.updatedOn = today()
      if (Object.keys(patch).length) jobs.push({ t, patch })
    }
    if (!jobs.length) {
      result.textContent = 'Selected tickets already match these settings.'
      return
    }
    const summary = [
      blocker === 'block' && 'Block: ' + reason,
      blocker === 'clear' && 'Clear blocker',
      owner && 'Assign to ' + owner.n,
      stage && 'Move to ' + stage,
      note && 'Append “' + note + '”',
    ].filter((t) => !!t)
    if (
      !confirm(
        [
          current.single
            ? 'Update #' + current.rows[0]!.no + '?'
            : 'Update ' + jobs.length + ' tickets?',
          ...summary,
          jobs.map((j) => '#' + j.t.no).join(', '),
        ].join('\n'),
      )
    )
      return
    $('bulkReport').hidden = true
    current.saving = true
    for (const control of element('bulkForm', HTMLFormElement).querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLButtonElement
    >('input,select,button'))
      control.disabled = true
    result.textContent = 'Saving…'
    const failed: string[] = [],
      changes: Ticket[] = []
    let next = 0
    async function worker() {
      while (current === session && state().ticket && next < jobs.length) {
        const { t, patch } = jobs[next++]!
        try {
          const change = await db.doc('tickets/' + t.id).update(patch, t.revision ?? null)
          changes.push(t)
          if (current === session) offerUndo(change, 'Updated #' + t.no)
        } catch (err) {
          failed.push(
            '#' +
              t.no +
              (errorCode(err) === 'edit-conflict'
                ? ' changed since selection'
                : ' could not be saved'),
          )
        }
        if (current === session)
          result.textContent =
            'Processed ' + (changes.length + failed.length) + ' of ' + jobs.length
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker))
    if (session !== current) return
    current.saving = false
    if (!failed.length) {
      closeBulk()
      toast(
        changes.length === 1
          ? 'Updated #' + changes[0]!.no
          : 'Updated ' + changes.length + ' tickets',
      )
      return
    }
    closeBulk()
    const report = $('bulkReport')
    report.hidden = false
    report.querySelector('span')!.textContent =
      'Updated ' +
      changes.length +
      ' of ' +
      jobs.length +
      '. ' +
      failed.join('. ') +
      (current.single
        ? '. Reopen Quick edit to review the latest version.'
        : '. Reopen Bulk edit to review the latest versions.')
    report.scrollIntoView({ block: 'nearest' })
  }

  function density(compact: boolean) {
    $('ticketGrid').classList.toggle('compact', compact)
    $('compactBoard').setAttribute('aria-pressed', String(compact))
  }
  $('compactBoard').onclick = () => {
    if (!state().board) return
    const compact = !$('ticketGrid').classList.contains('compact')
    LS.set('compact.' + state().uid, compact)
    density(compact)
  }
  function sync() {
    const { uid, board, ticket } = state()
    $('boardTools').hidden = !board
    $('bulkOpen').hidden = !ticket
    if (uid && board) density(LS.get('compact.' + uid, false))
    if (!ticket) {
      $('bulkReport').hidden = true
      if (session) closeBulk()
    }
  }
  function reset() {
    $('bulkReport').hidden = true
    $('bulkReport').querySelector('span')!.textContent = ''
    if (session) closeBulk()
    $('boardTools').hidden = true
    density(false)
  }
  return { quick: openChanges, sync, reset }
}
