import { WEEKDAY_LABELS, addDays, startOfWeek, weekdayMon0, dm } from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import { computeCoverage, validateSchedule } from '../validation/validateSchedule'
import type { DateRange } from '../validation/validateSchedule'
import type { Entry, ScheduleContext, Violation } from './types'

const net = (e: Entry) => (e.kind === 'trabalho' && e.start !== undefined && e.end !== undefined ? e.end - e.start - (e.breakMinutes ?? 0) : 0)

export interface CoverageNumbers {
  required: number
  assigned: number
  missing: number
}

export interface Impact {
  hoursBefore: number
  hoursAfter: number
  weekOffBefore: number
  weekOffAfter: number
  coverageBefore: CoverageNumbers
  coverageAfter: CoverageNumbers
  newConflicts: Violation[]
  resolvedConflicts: Violation[]
}

const key = (v: Violation) => `${v.code}|${v.employeeId}|${v.date}`

/** Aplica a alteração sobre uma cópia das entradas (substitui a entrada do funcionário no dia). */
export function applyChange(entries: Entry[], change: Entry): Entry[] {
  const found = entries.some((e) => e.employeeId === change.employeeId && e.date === change.date)
  return found
    ? entries.map((e) => (e.employeeId === change.employeeId && e.date === change.date ? change : e))
    : [...entries, change]
}

/** Troca o dia de dois funcionários (cada um assume o lançamento do outro). Sem um dos dois, nada muda. */
export function swapEntries(entries: Entry[], employeeId: string, date: DateStr, otherId: string): Entry[] {
  const a = entries.find((x) => x.employeeId === employeeId && x.date === date)
  const b = entries.find((x) => x.employeeId === otherId && x.date === date)
  if (!a || !b) return entries
  return entries.map((x) => (x === a ? { ...b, employeeId } : x === b ? { ...a, employeeId: otherId } : x))
}

const keyOf = (e: Entry) => `${e.employeeId}|${e.date}`
const sig = (e: Entry) => JSON.stringify([e.kind, e.shiftId ?? null, e.start ?? null, e.end ?? null, e.breakMinutes ?? null, e.note ?? null])

/** Células ("funcionário|data") que diferem da versão original, inclusive as retiradas: alterações ainda não salvas. */
export function changedKeys(original: Entry[], current: Entry[]): Set<string> {
  const saved = new Map(original.map((e) => [keyOf(e), sig(e)]))
  const now = new Set(current.map(keyOf))
  return new Set([...current.filter((e) => saved.get(keyOf(e)) !== sig(e)).map(keyOf), ...[...saved.keys()].filter((k) => !now.has(k))])
}

/** Consequências de uma edição: horas da semana, folgas, cobertura do dia e conflitos novos/resolvidos. */
export function computeImpact(ctx: ScheduleContext, entries: Entry[], range: DateRange, change: Entry): Impact {
  const after = applyChange(entries, change)
  const ws = startOfWeek(change.date)
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  const weekOf = (list: Entry[]) => list.filter((e) => e.employeeId === change.employeeId && week.includes(e.date))
  const hours = (list: Entry[]) => weekOf(list).reduce((s, e) => s + net(e), 0)
  const offs = (list: Entry[]) => weekOf(list).filter((e) => e.kind === 'folga').length
  const dayCov = (list: Entry[]): CoverageNumbers => {
    const { cells } = computeCoverage(ctx, list, { rangeStart: change.date, rangeEnd: change.date })
    const required = cells.reduce((s, c) => s + c.required, 0)
    const assigned = cells.reduce((s, c) => s + c.assigned, 0)
    return { required, assigned, missing: Math.max(0, required - assigned) }
  }
  const before = validateSchedule(ctx, entries, range).conflicts
  const now = validateSchedule(ctx, after, range).conflicts
  const beforeKeys = new Set(before.map(key))
  const nowKeys = new Set(now.map(key))
  return {
    hoursBefore: hours(entries),
    hoursAfter: hours(after),
    weekOffBefore: offs(entries),
    weekOffAfter: offs(after),
    coverageBefore: dayCov(entries),
    coverageAfter: dayCov(after),
    newConflicts: now.filter((c) => !beforeKeys.has(key(c))),
    resolvedConflicts: before.filter((c) => !nowKeys.has(key(c))),
  }
}

export interface DeptDay {
  departmentId: string
  required: number
  assigned: number
  missing: number
  /** linhas de cobertura que faltam (turno + quantidade) */
  rows: { shiftId: string; jobRoleId: string | null; required: number; assigned: number; missing: number }[]
}

export interface DaySummary extends CoverageNumbers {
  date: DateStr
  excess: number
  working: number
  byDepartment: DeptDay[]
}

export interface CoverageSummary {
  days: DaySummary[]
  deficitDays: DateStr[]
  totalMissing: number
}

/** Necessário x escalado x déficit x excedente por dia e por setor (recalculado a cada edição). */
export function coverageSummary(ctx: ScheduleContext, entries: Entry[], days: DateStr[]): CoverageSummary {
  const range = { rangeStart: days[0] as DateStr, rangeEnd: days[days.length - 1] as DateStr }
  const { cells } = computeCoverage(ctx, entries, range)
  const working = (d: DateStr) => entries.filter((e) => e.date === d && e.kind === 'trabalho').length
  const out: DaySummary[] = days.map((date) => {
    const c = cells.filter((x) => x.date === date)
    const depts = [...new Set(c.map((x) => x.departmentId))].sort()
    const byDepartment: DeptDay[] = depts.map((departmentId) => {
      const rows = c.filter((x) => x.departmentId === departmentId)
      const required = rows.reduce((s, x) => s + x.required, 0)
      const assigned = rows.reduce((s, x) => s + x.assigned, 0)
      return {
        departmentId,
        required,
        assigned,
        missing: Math.max(0, required - assigned),
        rows: rows.map((x) => ({ shiftId: x.shiftId, jobRoleId: x.jobRoleId, required: x.required, assigned: x.assigned, missing: Math.max(0, x.required - x.assigned) })),
      }
    })
    const required = byDepartment.reduce((s, x) => s + x.required, 0)
    const assigned = byDepartment.reduce((s, x) => s + x.assigned, 0)
    const w = working(date)
    return { date, required, assigned, missing: Math.max(0, required - assigned), excess: Math.max(0, w - assigned), working: w, byDepartment }
  })
  return {
    days: out,
    deficitDays: out.filter((d) => d.missing > 0).map((d) => d.date),
    totalMissing: out.reduce((s, d) => s + d.missing, 0),
  }
}

/** "Faltam 2 funcionários no turno Fechamento do setor Peixaria no sábado (12/12)." */
export function describeDeficit(i: { missing: number; shift: string; department: string; date: DateStr }): string {
  const verb = i.missing === 1 ? `Falta ${i.missing} funcionário` : `Faltam ${i.missing} funcionários`
  return `${verb} no turno ${i.shift} do setor ${i.department} no ${(WEEKDAY_LABELS[weekdayMon0(i.date)] as string).toLowerCase()} (${dm(i.date)}).`
}
