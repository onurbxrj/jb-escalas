import { parseHHMM } from '@/domain/calculations/time'
import type {
  Absence,
  Coverage,
  Employee,
  Entry,
  Peak,
  Shift,
  StoreHour,
  WorkRule,
} from '@/domain/scheduling/types'
import type {
  CoverageRow,
  EmployeeRow,
  PeakRow,
  ScheduleEntryRow,
  ShiftRow,
  StoreHour as StoreHourRow,
  UnavailabilityRow,
  WorkRuleRow,
} from './db'

/** "07:00:00" -> minutos. */
export const timeToMinutes = (t: string) => parseHHMM(t.slice(0, 5))

export const toShift = (s: ShiftRow): Shift => ({
  id: s.id,
  name: s.name,
  start: timeToMinutes(s.start_time),
  end: timeToMinutes(s.end_time),
  breakMinutes: s.break_minutes,
  netMinutes: s.net_minutes,
})

export const toRule = (r: WorkRuleRow): WorkRule => ({
  id: r.id,
  name: r.name,
  weeklyMaxMinutes: r.weekly_max_minutes,
  dailyMaxMinutes: r.daily_max_minutes,
  workDays: r.work_days,
  maxConsecutiveDays: r.max_consecutive_days,
  minBreakMinutes: r.min_break_minutes,
  minRestBetweenShiftsMinutes: r.min_rest_minutes,
  sundayOffEveryWeeks: r.sunday_off_every_weeks,
  requireConsecutiveDaysOff: r.require_consecutive_days_off,
  validFrom: r.valid_from,
  validTo: r.valid_to,
  isDefault: r.is_default,
  rhValidated: r.rh_validated,
  legalReference: r.legal_reference ?? undefined,
})

export const toEmployee = (e: EmployeeRow): Employee => ({
  id: e.id,
  name: e.full_name,
  departmentId: e.department_id,
  jobRoleId: e.job_role_id,
  weeklyMinutes: e.weekly_minutes,
  fixedDaysOff: e.fixed_days_off,
  preferredDaysOff: e.preferred_days_off,
  allowedShiftIds: e.allowed_shift_ids,
  defaultShiftId: e.default_shift_id,
  ruleId: e.work_rule_id,
  active: e.status === 'ativo',
})

export const toAbsence = (a: UnavailabilityRow): Absence => ({
  employeeId: a.employee_id,
  kind: a.kind as Absence['kind'],
  startDate: a.start_date,
  endDate: a.end_date,
})

export const toCoverage = (c: CoverageRow): Coverage => ({
  weekday: c.weekday,
  departmentId: c.department_id,
  jobRoleId: c.job_role_id,
  shiftId: c.shift_id,
  minCount: c.min_count,
})

export const toStoreHour = (h: StoreHourRow): StoreHour => ({
  weekday: h.weekday,
  isOpen: h.is_open,
  close: h.close_time ? timeToMinutes(h.close_time) : null,
})

export const toPeak = (r: PeakRow): Peak => ({
  departmentId: r.department_id,
  weekday: r.weekday,
  date: r.peak_date,
  start: timeToMinutes(r.start_time),
  end: timeToMinutes(r.end_time),
  minCount: r.min_count,
})

export const toEntry = (r: ScheduleEntryRow): Entry => ({
  employeeId: r.employee_id,
  date: r.date,
  kind: r.kind as Entry['kind'],
  shiftId: r.shift_id,
  start: r.start_minutes ?? undefined,
  end: r.end_minutes ?? undefined,
  breakMinutes: r.break_minutes ?? undefined,
  note: r.note ?? undefined,
})
