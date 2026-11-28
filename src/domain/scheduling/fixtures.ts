import { parseHHMM } from '../calculations/time'
import type { Coverage, Employee, Entry, ScheduleContext, Shift, WorkRule } from './types'

export function makeShift(id: string, start: string, end: string, breakMinutes = 60): Shift {
  const s = parseHHMM(start)
  const e = parseHHMM(end)
  return { id, name: id, start: s, end: e, breakMinutes, netMinutes: e - s - breakMinutes }
}

export const SHIFT_OPEN = makeShift('abertura', '07:00', '16:24')
export const SHIFT_MID = makeShift('intermediario', '08:00', '17:24')
export const SHIFT_CLOSE = makeShift('fechamento', '09:36', '19:00')

export function makeRule(over: Partial<WorkRule> = {}): WorkRule {
  return {
    id: 'regra-demo',
    name: 'Demonstrativa 44h',
    weeklyMaxMinutes: 2640,
    dailyMaxMinutes: 600,
    workDays: 5,
    maxConsecutiveDays: 6,
    minBreakMinutes: 60,
    minRestBetweenShiftsMinutes: 660,
    sundayOffEveryWeeks: 3,
    requireConsecutiveDaysOff: false,
    validFrom: '2020-01-01',
    validTo: null,
    isDefault: true,
    rhValidated: false,
    ...over,
  }
}

export function makeEmployee(id: string, over: Partial<Employee> = {}): Employee {
  return {
    id,
    name: `Funcionário ${id}`,
    departmentId: 'peixaria',
    jobRoleId: 'peixeiro',
    weeklyMinutes: 2640,
    fixedDaysOff: [],
    preferredDaysOff: [],
    allowedShiftIds: [],
    defaultShiftId: 'abertura',
    ruleId: null,
    active: true,
    ...over,
  }
}

export function makeTeam(n: number, over: Partial<Employee> = {}): Employee[] {
  return Array.from({ length: n }, (_, i) =>
    makeEmployee(`f${String(i + 1).padStart(2, '0')}`, over),
  )
}

/** Cobertura mínima igual todos os dias (0..6) para um turno. */
export function everyDay(shiftId: string, minCount: number, departmentId = 'peixaria'): Coverage[] {
  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    departmentId,
    jobRoleId: null,
    shiftId,
    minCount,
  }))
}

export function makeContext(over: Partial<ScheduleContext> = {}): ScheduleContext {
  return {
    employees: [],
    shifts: [SHIFT_OPEN, SHIFT_MID, SHIFT_CLOSE],
    rules: [makeRule()],
    absences: [],
    coverages: [],
    history: [],
    ...over,
  }
}

export function work(employeeId: string, date: string, shift: Shift = SHIFT_OPEN): Entry {
  return {
    employeeId,
    date,
    kind: 'trabalho',
    shiftId: shift.id,
    start: shift.start,
    end: shift.end,
    breakMinutes: shift.breakMinutes,
  }
}

export function off(employeeId: string, date: string): Entry {
  return { employeeId, date, kind: 'folga' }
}
