import type { Ticket, WorkLog } from '../../shared/domain.mts'
type Log = WorkLog & { originalLabel?: string }
type LogOptions = {
  from: string
  to: string
  all: Log[]
  filtered: Log[]
  isFiltered: boolean
  rmBase: string
  longQ: (l: Log) => boolean
  types: { n: string }[]
  internalPeople: string[]
  reportLabel: (s: string) => string
  capacity: { total: number; people: { name: string; leave: number; available: number }[] } | null
}
type BoardOptions = {
  active: Ticket[]
  archived: Ticket[]
  todayStr: string
  rmBase: string
  stageLabel: (s: string) => string
  healthOf: (t: Ticket) => string
  healthLabels: Record<string, string>
  teamOf: (s?: string) => string
}
type Point = { r: number; c: number }
type Cell = string | number | null
type DataCell = { v: string | number | boolean; t: string; l?: { Target: string } }
type ExcelSheet = Record<string, { t: string; z?: string } | { wch: number }[]>
declare global {
  interface Window {
    XLSX?: {
      utils: {
        encode_cell: (p: Point) => string
        encode_range: (range: { s: Point; e: Point }) => string
        book_new: () => object
        aoa_to_sheet: (rows: Cell[][]) => ExcelSheet
        book_append_sheet: (book: object, sheet: object, name: string) => void
      }
      writeFile: (book: object, name: string) => void
    }
  }
}
type Excel = NonNullable<Window['XLSX']>

const UNPLANNED_HEADERS = [
  'Date',
  'Ticket no.',
  'Ticket link',
  'Type',
  'Description',
  'Handled by',
  'Minutes spent',
  'Hours spent',
  'Story points',
  'Urgent',
  'Request time',
  'Requested by',
  'Status',
  'Delayed ticket no.',
  'Delayed ticket link',
  'Root cause / notes',
  'App fix could remove it?',
  'Counted in totals',
]

const TICKET_HEADERS = [
  'Ticket #',
  'Title',
  'PIC',
  'Team',
  'Stage',
  'Health',
  'Blocked',
  'Kendala',
  'Latest Update',
  'Last Check-in',
  'Stage Since',
  'Redmine Link',
]

function strCell(val: unknown) {
  return { t: 's', v: String(val ?? '') }
}

function numCell(val: unknown) {
  if (val === null || val === undefined || val === '') return strCell('')
  const n = Number(val)
  return Number.isFinite(n) ? { t: 'n', v: n } : strCell('')
}

function boolCell(val: unknown) {
  return { t: 'b', v: Boolean(val) }
}

function linkCell(display: string, target: string) {
  if (!display || !target) return strCell('')
  return { t: 's', v: String(display), l: { Target: String(target) } }
}

function buildSheetFromCells(XLSX: Excel, headers: string[], cellRows: DataCell[][]) {
  const ws: Record<string, unknown> = {}
  const totalRows = cellRows.length + 1
  const totalCols = headers.length
  const widths = headers.map((h) => String(h).length)

  for (let c = 0; c < totalCols; c++) {
    ws[XLSX.utils.encode_cell({ r: 0, c })] = strCell(headers[c])
  }

  for (let r = 0; r < cellRows.length; r++) {
    const row = cellRows[r]!
    for (let c = 0; c < totalCols; c++) {
      const cell = row[c] || strCell('')
      ws[XLSX.utils.encode_cell({ r: r + 1, c })] = cell
      const len = String(cell.v ?? '').length
      if (len > widths[c]!) widths[c] = len
    }
  }

  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, totalRows - 1), c: Math.max(0, totalCols - 1) },
  })
  ws['!cols'] = widths.map((w) => ({ wch: Math.min(60, Math.max(10, w + 2)) }))
  ws['!views'] = [{ state: 'frozen', ySplit: 1 }]
  return ws
}

function roundHours(minutes: number) {
  return Math.round((minutes / 60) * 100) / 100
}

function unplannedToCells(entries: Log[], rmBase: string, longQ: LogOptions['longQ']) {
  const sorted = [...entries].sort(
    (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.ts || 0) - (b.ts || 0),
  )
  return sorted.map((l) => {
    const mins =
      l.minutes === null || l.minutes === undefined || String(l.minutes) === ''
        ? null
        : Number(l.minutes)
    const hrs = mins !== null && Number.isFinite(mins) ? roundHours(mins) : null
    const ticketNo = String(l.ticket || '')
    const delayedNo = String(l.delayed || '')
    return [
      strCell(l.date || ''),
      strCell(ticketNo),
      ticketNo ? linkCell('#' + ticketNo, rmBase + encodeURIComponent(ticketNo)) : strCell(''),
      strCell(l.type || ''),
      strCell(l.desc || ''),
      strCell(l.originalLabel ?? l.by ?? ''),
      numCell(mins),
      numCell(hrs),
      numCell(l.sp),
      boolCell(l.urgent),
      strCell(l.reqTime || ''),
      strCell(l.reqBy || ''),
      strCell(l.status || ''),
      strCell(delayedNo),
      delayedNo ? linkCell('#' + delayedNo, rmBase + encodeURIComponent(delayedNo)) : strCell(''),
      strCell(l.notes || ''),
      strCell(l.appFix || ''),
      strCell(longQ(l) ? 'Excluded (>8h)' : 'Yes'),
    ]
  })
}

function buildSummarySheet(XLSX: Excel, entries: Log[], opts: LogOptions) {
  const longExcluded = entries.filter(opts.longQ)
  const counted = entries.filter((l) => !opts.longQ(l))
  const sumMin = (arr: Log[]) => arr.reduce((acc, x) => acc + (Number(x.minutes) || 0), 0)
  const totalMin = sumMin(counted)
  const urgentCount = counted.filter((l) => l.urgent).length

  const rows = [
    [strCell('From'), strCell(opts.from || ''), strCell(''), strCell(''), strCell('')],
    [strCell('To'), strCell(opts.to || ''), strCell(''), strCell(''), strCell('')],
    [strCell('Counted entries'), numCell(counted.length), strCell(''), strCell(''), strCell('')],
    [
      strCell('Excluded entries (>8h)'),
      numCell(longExcluded.length),
      strCell(''),
      strCell(''),
      strCell(''),
    ],
    [
      strCell('Total counted hours'),
      numCell(roundHours(totalMin)),
      strCell(''),
      strCell(''),
      strCell(''),
    ],
    [strCell('Urgent requests'), numCell(urgentCount), strCell(''), strCell(''), strCell('')],
    [strCell(''), strCell(''), strCell(''), strCell(''), strCell('')],
    [
      strCell('By work type'),
      strCell('Requests'),
      strCell('Minutes'),
      strCell('Hours'),
      strCell('Share %'),
    ],
  ]

  for (const t of opts.types) {
    const sub = counted.filter((l) => l.type === t.n)
    const m = sumMin(sub)
    const share = totalMin > 0 ? Math.round((m / totalMin) * 1000) / 10 : 0
    rows.push([
      strCell(t.n),
      numCell(sub.length),
      numCell(m),
      numCell(roundHours(m)),
      numCell(share),
    ])
  }

  rows.push([strCell(''), strCell(''), strCell(''), strCell(''), strCell('')])
  rows.push([
    strCell('By person'),
    strCell('Requests'),
    strCell('Minutes'),
    strCell('Hours'),
    strCell('Share %'),
  ])

  for (const p of opts.internalPeople) {
    const sub = counted.filter((l) => l.by === p)
    const m = sumMin(sub)
    const share = totalMin > 0 ? Math.round((m / totalMin) * 1000) / 10 : 0
    rows.push([
      strCell(opts.reportLabel?.(p) || p),
      numCell(sub.length),
      numCell(m),
      numCell(roundHours(m)),
      numCell(share),
    ])
  }

  rows.push([strCell(''), strCell(''), strCell(''), strCell(''), strCell('')])
  rows.push([
    strCell('By requester'),
    strCell('Requests'),
    strCell('Minutes'),
    strCell('Hours'),
    strCell(''),
  ])

  const byReq = new Map<string, { req: string; count: number; mins: number }>()
  for (const l of counted) {
    const req = String(l.reqBy || 'Unknown').trim() || 'Unknown'
    const rec = byReq.get(req) || { req, count: 0, mins: 0 }
    rec.count += 1
    rec.mins += Number(l.minutes) || 0
    byReq.set(req, rec)
  }
  const reqRows = [...byReq.values()].sort((a, b) => b.mins - a.mins || b.count - a.count)
  for (const r of reqRows) {
    rows.push([
      strCell(r.req),
      numCell(r.count),
      numCell(r.mins),
      numCell(roundHours(r.mins)),
      strCell(''),
    ])
  }

  if (opts.capacity) {
    rows.push([strCell('Team hours available'), numCell(opts.capacity.total / 60)])
    rows.push(
      ['Person', 'Leave (h)', 'Available (h)', 'Filtered hours', 'Utilization %'].map(strCell),
    )
    for (const p of opts.capacity.people) {
      const used = sumMin(counted.filter((l) => l.by === p.name))
      rows.push([
        strCell(opts.reportLabel?.(p.name) || p.name),
        numCell(p.leave / 60),
        numCell(p.available / 60),
        numCell(roundHours(used)),
        p.available ? numCell(Math.round((1000 * used) / p.available) / 10) : strCell(''),
      ])
    }
  }
  return buildSheetFromCells(XLSX, ['Metric', 'Value', 'Minutes', 'Hours', 'Share %'], rows)
}

function buildUnplannedWorkbook(XLSX: Excel, opts: LogOptions) {
  const wb = XLSX.utils.book_new()
  const filteredCells = unplannedToCells(opts.filtered, opts.rmBase, opts.longQ)
  const wsMain = buildSheetFromCells(XLSX, UNPLANNED_HEADERS, filteredCells)
  XLSX.utils.book_append_sheet(wb, wsMain, 'Unplanned log')

  const wsSummary = buildSummarySheet(XLSX, opts.filtered, opts)
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary')

  if (opts.isFiltered && Array.isArray(opts.all)) {
    const allCells = unplannedToCells(opts.all, opts.rmBase, opts.longQ)
    const wsAll = buildSheetFromCells(XLSX, UNPLANNED_HEADERS, allCells)
    XLSX.utils.book_append_sheet(wb, wsAll, 'All entries')
  }

  const from = opts.from || 'start'
  const to = opts.to || 'end'
  return {
    workbook: wb,
    filename: `marvel-unplanned-${from}_to_${to}.xlsx`,
    rowCount: opts.filtered.length,
  }
}

function ticketsToCells(list: Ticket[], opts: BoardOptions) {
  return list.map((t) => {
    const h = opts.healthOf(t)
    const no = String(t.no || '')
    return [
      strCell(no ? '#' + no : ''),
      strCell(t.title || ''),
      strCell(t.pic || ''),
      strCell(t.team || opts.teamOf(t.pic) || ''),
      strCell(opts.stageLabel(t.status)),
      strCell(opts.healthLabels[h] || 'Closed'),
      boolCell(t.blocked),
      strCell(t.kendala || ''),
      strCell(t.update || ''),
      strCell(t.updatedOn || ''),
      strCell(t.statusSince || ''),
      no ? linkCell('#' + no, opts.rmBase + encodeURIComponent(no)) : strCell(''),
    ]
  })
}

function buildTicketsWorkbook(XLSX: Excel, opts: BoardOptions) {
  const wb = XLSX.utils.book_new()
  const activeCells = ticketsToCells(opts.active, opts)
  const wsActive = buildSheetFromCells(XLSX, TICKET_HEADERS, activeCells)
  XLSX.utils.book_append_sheet(wb, wsActive, 'Active board')

  const archiveCells = ticketsToCells(opts.archived, opts)
  const wsArchive = buildSheetFromCells(XLSX, TICKET_HEADERS, archiveCells)
  XLSX.utils.book_append_sheet(wb, wsArchive, 'Archive')

  return {
    workbook: wb,
    filename: `marvel-sprint-board-${opts.todayStr}.xlsx`,
    rowCount: opts.active.length + opts.archived.length,
  }
}

function csvEscape(val: unknown) {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function buildCsvFallback(headers: string[], cellRows: DataCell[][]) {
  const lines = [headers.map(csvEscape).join(',')]
  for (const row of cellRows) {
    lines.push(row.map((c) => csvEscape(c.v)).join(','))
  }
  return '\uFEFF' + lines.join('\r\n')
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function exportUnplannedExcel(opts: LogOptions) {
  if (!opts.filtered || opts.filtered.length === 0) {
    return { exported: false, reason: 'empty' }
  }
  if (window.XLSX) {
    const { workbook, filename, rowCount } = buildUnplannedWorkbook(window.XLSX, opts)
    window.XLSX.writeFile(workbook, filename)
    return { exported: true, format: 'xlsx', filename, rowCount }
  }
  const cells = unplannedToCells(opts.filtered, opts.rmBase, opts.longQ)
  const csv = buildCsvFallback(UNPLANNED_HEADERS, cells)
  const filename = `marvel-unplanned-${opts.from || 'start'}_to_${opts.to || 'end'}.csv`
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename)
  return { exported: true, format: 'csv', filename, rowCount: opts.filtered.length }
}

function exportTicketsExcel(opts: BoardOptions) {
  const total = (opts.active?.length || 0) + (opts.archived?.length || 0)
  if (total === 0) {
    return { exported: false, reason: 'empty' }
  }
  if (window.XLSX) {
    const { workbook, filename, rowCount } = buildTicketsWorkbook(window.XLSX, opts)
    window.XLSX.writeFile(workbook, filename)
    return { exported: true, format: 'xlsx', filename, rowCount }
  }
  const cells = ticketsToCells([...opts.active, ...opts.archived], opts)
  const csv = buildCsvFallback(TICKET_HEADERS, cells)
  const filename = `marvel-sprint-board-${opts.todayStr}.csv`
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename)
  return { exported: true, format: 'csv', filename, rowCount: total }
}

export {
  UNPLANNED_HEADERS,
  TICKET_HEADERS,
  buildUnplannedWorkbook,
  buildTicketsWorkbook,
  buildCsvFallback,
  exportUnplannedExcel,
  exportTicketsExcel,
}
