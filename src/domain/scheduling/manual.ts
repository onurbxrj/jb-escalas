import { eachDay, expandToFullWeeks } from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import { validateSchedule } from '../validation/validateSchedule'
import type { Absence, Employee, Entry, GenerationInput, GenerationResult, Shift } from './types'

/** Uma célula da grade. */
export interface CellRef {
  employeeId: string
  date: DateStr
}

export type Brush = { kind: 'folga' } | { kind: 'trabalho'; shift: Shift }

const sameCell = (a: CellRef, b: CellRef) => a.employeeId === b.employeeId && a.date === b.date

/** Férias, afastamento e indisponibilidade nunca são movidos nem sobrescritos. */
export const isMovable = (e: Entry | undefined): boolean => e?.kind === 'trabalho' || e?.kind === 'folga'

/** Lançamentos iniciais de uma pessoa: folga em todos os dias, exceto as ausências cadastradas. */
export function employeeWeekEntries(emp: Employee, absences: Absence[], rangeStart: DateStr, rangeEnd: DateStr): Entry[] {
  return eachDay(rangeStart, rangeEnd).map((date) => {
    const a = absences.find((x) => x.employeeId === emp.id && x.startDate <= date && date <= x.endDate)
    return a ? { employeeId: emp.id, date, kind: a.kind, ...(a.note && { note: a.note }) } : { employeeId: emp.id, date, kind: 'folga' }
  })
}

/** Escala em branco, para montar à mão. Passa pela mesma validação das escalas geradas. */
export function blankSchedule(input: GenerationInput): GenerationResult {
  const { start: rangeStart, end: rangeEnd } = expandToFullWeeks(input.periodStart, input.periodEnd)
  const employees = input.employees.filter((e) => e.active)
  const entries = employees.flatMap((e) => employeeWeekEntries(e, input.absences, rangeStart, rangeEnd))
  const v = validateSchedule({ ...input, employees }, entries, { rangeStart, rangeEnd })
  return {
    status: 'manual',
    rangeStart,
    rangeEnd,
    entries,
    conflicts: v.conflicts,
    deficits: v.deficits,
    peaks: v.peaks,
    warnings: v.warnings,
    diagnostics: [],
    iterations: 0,
    hoursByEmployee: v.hoursByEmployee,
  }
}

/** Troca o conteúdo de duas células. Devolve a própria lista quando nada muda. */
export function swapCells(entries: Entry[], a: CellRef, b: CellRef): Entry[] {
  if (sameCell(a, b)) return entries
  const x = entries.find((e) => sameCell(e, a))
  const y = entries.find((e) => sameCell(e, b))
  if (!x || !y || !isMovable(x) || !isMovable(y)) return entries
  return entries.map((e) => (e === x ? { ...y, ...a } : e === y ? { ...x, ...b } : e))
}

/** Aplica o turno (ou a folga) escolhido na célula. Devolve a própria lista quando nada muda. */
export function paintCell(entries: Entry[], cell: CellRef, brush: Brush): Entry[] {
  const old = entries.find((e) => sameCell(e, cell))
  if (!old || !isMovable(old)) return entries
  const s = brush.kind === 'trabalho' ? brush.shift : null
  const unchanged = s
    ? old.kind === 'trabalho' && old.shiftId === s.id && old.start === s.start && old.end === s.end && old.breakMinutes === s.breakMinutes
    : old.kind === 'folga'
  if (unchanged) return entries
  const next: Entry = {
    employeeId: cell.employeeId,
    date: cell.date,
    kind: brush.kind,
    ...(s && { shiftId: s.id, start: s.start, end: s.end, breakMinutes: s.breakMinutes }),
    ...(old.note !== undefined && { note: old.note }),
  }
  return entries.map((e) => (e === old ? next : e))
}

/** Retira a pessoa da escala. A última não sai: devolve a própria lista. */
export function removeEmployee(entries: Entry[], employeeId: string): Entry[] {
  const rest = entries.filter((e) => e.employeeId !== employeeId)
  return rest.length === 0 ? entries : rest
}
