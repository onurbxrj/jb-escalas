import type { Workbook, Worksheet } from 'exceljs'
import { WEEKDAY_SHORT, eachDay, weekdayMon0 } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { dmy } from '@/domain/calculations/dates'
import { filterDataset, netMinutes } from '@/domain/export/build'
import { statusUpper } from '@/domain/scheduling/labels'
import type { ExportDataset, ExportOptions } from '@/domain/export/types'
import type { Entry } from '@/domain/scheduling/types'

const INK = 'FF171717'
const BRAND = 'FFFACC15'
const BRAND_SOFT = 'FFFEF9C3'
const GRAY = 'FFF1F5F9'
const SITUATION: Record<Entry['kind'], string> = {
  trabalho: 'Trabalho',
  folga: 'Folga',
  ferias: 'Férias',
  afastamento: 'Afastamento',
  indisponivel: 'Indisponível',
  outra_loja: 'Em outra loja',
}
const CELL_TEXT: Record<Exclude<Entry['kind'], 'trabalho'>, string> = {
  folga: 'FOLGA',
  ferias: 'FÉRIAS',
  afastamento: 'AFASTAMENTO',
  indisponivel: 'INDISPONÍVEL',
  outra_loja: 'EM OUTRA LOJA',
}

const utc = (d: DateStr) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))))
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const colName = (n: number) => {
  let s = ''
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s
  return s
}

function solid(argb: string) {
  return { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } }
}

function titleRows(ws: Worksheet, ds: ExportDataset, o: ExportOptions, lastCol: number) {
  ws.mergeCells(1, 1, 1, lastCol)
  const t = ws.getCell(1, 1)
  t.value = `${ds.company.toUpperCase()} — ESCALA DE TRABALHO`
  t.font = { bold: true, size: 14, color: { argb: BRAND } }
  t.fill = solid(INK)
  t.alignment = { vertical: 'middle' }
  ws.getRow(1).height = 26
  ws.mergeCells(2, 1, 2, lastCol)
  ws.getCell(2, 1).value = `${ds.storeName} · Período ${dmy(o.from)} a ${dmy(o.to)} · Versão ${ds.version} · ${statusUpper(ds.status)} · Emitida em ${dmy(ds.issuedAt)}`
  ws.getCell(2, 1).font = { bold: true, size: 10 }
  ws.mergeCells(3, 1, 3, lastCol)
  ws.getCell(3, 1).value = 'Horário = entrada–saída (intervalo já descontado da jornada). FOLGA, FÉRIAS, AFASTAMENTO e INDISPONÍVEL são destacados por cor e por texto.'
  ws.getCell(3, 1).font = { size: 9, color: { argb: 'FF475569' } }
}

/** Cores condicionais: continuam funcionando se o usuário editar a célula. */
function colorRules(ws: Worksheet, ref: string) {
  const rule = (text: string, bg: string, priority: number) => ({
    type: 'containsText' as const,
    operator: 'containsText' as const,
    text,
    priority,
    style: { fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: bg } } },
  })
  ws.addConditionalFormatting({
    ref,
    rules: [
      rule('FOLGA', 'FFE2E8F0', 1),
      rule('FÉRIAS', 'FFDBEAFE', 2),
      rule('AFASTAMENTO', 'FFEDE9FE', 3),
      rule('INDISPON', 'FFFFEDD5', 4),
      rule('EM OUTRA', 'FFCCFBF1', 5),
      rule(':', 'FFDCFCE7', 5),
    ],
  })
}

/** Monta a pasta de trabalho (Escala, Detalhado, Resumo, Cobertura) a partir dos dados filtrados. */
export async function buildWorkbook(ds: ExportDataset, o: ExportOptions): Promise<Workbook> {
  const mod = (await import('exceljs')) as unknown as { default?: typeof import('exceljs'); Workbook?: typeof import('exceljs').Workbook }
  const Wb = (mod.default?.Workbook ?? mod.Workbook) as typeof import('exceljs').Workbook
  const wb = new Wb()
  wb.creator = 'JB Escalas'
  wb.title = `Escala ${ds.storeName}`
  const f = filterDataset(ds, o)
  const idx = new Map(f.entries.map((e) => [`${e.employeeId}|${e.date}`, e]))
  const holidays = new Set(ds.holidays.map((h) => h.date))

  /* ---------- Escala ---------- */
  const sc = wb.addWorksheet('Escala', { views: [{ state: 'frozen', xSplit: 3, ySplit: 5 }] })
  const dayCols = f.days.length
  const lastCol = 3 + dayCols + 3
  titleRows(sc, ds, o, lastCol)
  const head = sc.getRow(5)
  ;['Funcionário', 'Função', 'Setor'].forEach((t, i) => (head.getCell(i + 1).value = t))
  f.days.forEach((d, i) => {
    const c = head.getCell(4 + i)
    c.value = utc(d)
    c.numFmt = 'ddd dd/mm'
    c.fill = solid(holidays.has(d) ? BRAND : weekdayMon0(d) === 6 ? BRAND_SOFT : GRAY)
  })
  ;['Dias trab.', 'Folgas', 'Horas'].forEach((t, i) => (head.getCell(4 + dayCols + i).value = t))
  head.eachCell((c) => {
    c.font = { bold: true, size: 9 }
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    c.border = { bottom: { style: 'thin' } }
    if (!c.fill || (c.fill as { type?: string }).type !== 'pattern') c.fill = solid(GRAY)
  })
  head.height = 24
  f.employees.forEach((emp, r) => {
    const row = sc.getRow(6 + r)
    row.getCell(1).value = emp.name
    row.getCell(2).value = emp.role
    row.getCell(3).value = emp.department
    let worked = 0
    let off = 0
    let minutes = 0
    f.days.forEach((d, i) => {
      const e = idx.get(`${emp.id}|${d}`)
      const c = row.getCell(4 + i)
      c.alignment = { horizontal: 'center', vertical: 'middle' }
      c.font = { size: 9 }
      if (!e) return
      if (e.kind === 'trabalho') {
        c.value = e.start !== undefined && e.end !== undefined ? `${hhmm(e.start)}–${hhmm(e.end)}` : 'Trabalho'
        worked++
        minutes += netMinutes(e)
      } else {
        c.value = CELL_TEXT[e.kind]
        c.font = { size: 9, bold: true }
        if (e.kind === 'folga') off++
      }
    })
    const range = `${colName(4)}${6 + r}:${colName(3 + dayCols)}${6 + r}`
    row.getCell(4 + dayCols).value = { formula: `COUNTIF(${range},"*:*")`, result: worked }
    row.getCell(5 + dayCols).value = { formula: `COUNTIF(${range},"FOLGA")`, result: off }
    const h = row.getCell(6 + dayCols)
    h.value = minutes / 1440
    h.numFmt = '[h]:mm'
    for (let c = 4 + dayCols; c <= 6 + dayCols; c++) {
      row.getCell(c).alignment = { horizontal: 'center' }
      row.getCell(c).font = { bold: true, size: 9 }
    }
    row.getCell(1).font = { size: 9, bold: true }
  })
  sc.getColumn(1).width = 32
  sc.getColumn(2).width = 22
  sc.getColumn(3).width = 14
  for (let c = 4; c < 4 + dayCols; c++) sc.getColumn(c).width = 13
  for (let c = 4 + dayCols; c <= lastCol; c++) sc.getColumn(c).width = 10
  sc.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: lastCol } }
  if (f.employees.length) colorRules(sc, `${colName(4)}6:${colName(3 + dayCols)}${5 + f.employees.length}`)

  /* ---------- Detalhado ---------- */
  const dt = wb.addWorksheet('Detalhado', { views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }] })
  const dHead = ['Data', 'Dia', 'Funcionário', 'Função', 'Setor', 'Situação', 'Entrada', 'Saída', 'Intervalo', 'Jornada', 'Observações']
  dt.addRow(dHead)
  dt.getRow(1).eachCell((c) => {
    c.font = { bold: true, size: 10 }
    c.fill = solid(GRAY)
    c.border = { bottom: { style: 'thin' } }
  })
  for (const emp of f.employees) {
    for (const d of eachDay(o.from, o.to)) {
      const e = idx.get(`${emp.id}|${d}`)
      if (!e) continue
      const row = dt.addRow([
        utc(d),
        WEEKDAY_SHORT[weekdayMon0(d)],
        emp.name,
        emp.role,
        emp.department,
        SITUATION[e.kind],
        e.kind === 'trabalho' && e.start !== undefined ? e.start / 1440 : null,
        e.kind === 'trabalho' && e.end !== undefined ? e.end / 1440 : null,
        e.kind === 'trabalho' ? (e.breakMinutes ?? 0) / 1440 : null,
        e.kind === 'trabalho' ? netMinutes(e) / 1440 : null,
        e.note ?? '',
      ])
      row.getCell(1).numFmt = 'dd/mm/yyyy'
      ;[7, 8, 9].forEach((c) => (row.getCell(c).numFmt = 'hh:mm'))
      row.getCell(10).numFmt = '[h]:mm'
    }
  }
  ;[12, 7, 32, 22, 14, 14, 10, 10, 11, 10, 40].forEach((w, i) => (dt.getColumn(i + 1).width = w))
  if (dt.rowCount > 1) dt.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: dHead.length } }

  /* ---------- Resumo ---------- */
  const rs = wb.addWorksheet('Resumo', { views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }] })
  const rHead = ['Funcionário', 'Função', 'Setor', 'Jornada contratual (h/sem)', 'Dias trabalhados', 'Folgas', 'Férias/afastamento/indisp.', 'Horas no período']
  rs.addRow(rHead)
  rs.getRow(1).eachCell((c) => {
    c.font = { bold: true, size: 10 }
    c.fill = solid(GRAY)
    c.alignment = { wrapText: true, vertical: 'middle' }
  })
  rs.getRow(1).height = 30
  f.employees.forEach((emp) => {
    const mine = f.entries.filter((e) => e.employeeId === emp.id)
    const row = rs.addRow([
      emp.name,
      emp.role,
      emp.department,
      emp.weeklyMinutes / 60,
      mine.filter((e) => e.kind === 'trabalho').length,
      mine.filter((e) => e.kind === 'folga').length,
      mine.filter((e) => ['ferias', 'afastamento', 'indisponivel'].includes(e.kind)).length,
      mine.reduce((s, e) => s + netMinutes(e), 0) / 1440,
    ])
    row.getCell(8).numFmt = '[h]:mm'
  })
  if (f.employees.length) {
    const first = 2
    const last = 1 + f.employees.length
    const tot = rs.addRow([
      'TOTAL', '', '', '',
      { formula: `SUM(E${first}:E${last})`, result: f.entries.filter((e) => e.kind === 'trabalho').length },
      { formula: `SUM(F${first}:F${last})`, result: f.entries.filter((e) => e.kind === 'folga').length },
      { formula: `SUM(G${first}:G${last})`, result: f.entries.filter((e) => ['ferias', 'afastamento', 'indisponivel'].includes(e.kind)).length },
      { formula: `SUM(H${first}:H${last})`, result: f.entries.reduce((s, e) => s + netMinutes(e), 0) / 1440 },
    ])
    tot.font = { bold: true }
    tot.getCell(8).numFmt = '[h]:mm'
  }
  ;[32, 22, 14, 14, 12, 10, 16, 14].forEach((w, i) => (rs.getColumn(i + 1).width = w))

  /* ---------- Cobertura ---------- */
  const cv = wb.addWorksheet('Cobertura', { views: [{ state: 'frozen', xSplit: 0, ySplit: 1 }] })
  const cHead = ['Data', 'Dia', 'Setor', 'Turno', 'Necessários', 'Escalados', 'Déficit']
  cv.addRow(cHead)
  cv.getRow(1).eachCell((c) => {
    c.font = { bold: true, size: 10 }
    c.fill = solid(GRAY)
  })
  const deptName = (id: string) => ds.names.department[id] ?? id
  const shiftName = (id: string) => ds.names.shift[id] ?? id
  const cov = ds.coverage
    .filter((c) => c.date >= o.from && c.date <= o.to && (o.department === 'all' || deptName(c.departmentId) === o.department))
    .sort((a, b) => a.date.localeCompare(b.date) || deptName(a.departmentId).localeCompare(deptName(b.departmentId)))
  cov.forEach((c, i) => {
    const r = i + 2
    const row = cv.addRow([utc(c.date), WEEKDAY_SHORT[weekdayMon0(c.date)], deptName(c.departmentId), shiftName(c.shiftId), c.required, c.assigned, { formula: `MAX(0,E${r}-F${r})`, result: Math.max(0, c.required - c.assigned) }])
    row.getCell(1).numFmt = 'dd/mm/yyyy'
  })
  ;[12, 7, 18, 16, 13, 12, 10].forEach((w, i) => (cv.getColumn(i + 1).width = w))
  if (cov.length) {
    cv.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cHead.length } }
    cv.addConditionalFormatting({
      ref: `G2:G${cov.length + 1}`,
      rules: [{ type: 'cellIs', operator: 'greaterThan', formulae: ['0'], priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } }, font: { bold: true, color: { argb: 'FFB91C1C' } } } }],
    })
  }
  return wb
}

export async function workbookToBlob(wb: Workbook): Promise<Blob> {
  const buf = await wb.xlsx.writeBuffer()
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
