import type { ExportDataset } from '@/domain/export/types'
import type { ValidationResult } from '@/domain/validation/validateSchedule'
import type { Department, HolidayRow, JobRole, ShiftRow } from '@/services/db'
import type { LoadedSchedule } from '@/services/schedules'

/**
 * Monta os dados da exportação a partir da escala carregada. Só nomes, setores, funções e horários:
 * nenhum dado pessoal (telefone, matrícula, observações cadastrais) entra no documento.
 */
export function buildExportDataset(i: {
  loaded: LoadedSchedule
  /** entradas atuais (podem incluir edições ainda não salvas) */
  entries: LoadedSchedule['entries']
  validation: ValidationResult
  storeName: string
  departments: Department[]
  roles: JobRole[]
  shifts: ShiftRow[]
  holidays: Pick<HolidayRow, 'holiday_date' | 'name' | 'store_id'>[]
  today: string
}): ExportDataset {
  const { loaded: l } = i
  const dept = new Map(i.departments.map((d) => [d.id, d.name]))
  const role = new Map(i.roles.map((r) => [r.id, r.name]))
  const live = new Map(l.ctx.employees.map((e) => [e.id, e]))
  const ids = [...new Set(i.entries.map((e) => e.employeeId))]
  const employees = ids.map((id) => {
    const e = live.get(id)
    const snap = l.snapshots.get(id)
    return {
      id,
      name: snap?.name ?? e?.name ?? 'Funcionário',
      role: role.get(e?.jobRoleId ?? snap?.jobRoleId ?? '') ?? '—',
      department: dept.get(e?.departmentId ?? snap?.departmentId ?? '') ?? '—',
      weeklyMinutes: e?.weeklyMinutes ?? 0,
    }
  })
  const s = l.schedule
  return {
    company: 'Grupo JB Pescados',
    storeName: i.storeName,
    scheduleStart: s.period_start,
    scheduleEnd: s.period_end,
    version: s.version,
    status: s.status,
    approvedBy: s.approved_by ? (l.people.get(s.approved_by) ?? null) : null,
    issuedAt: i.today,
    employees,
    entries: i.entries,
    coverage: i.validation.coverage,
    deficits: i.validation.deficits,
    peaks: i.validation.peaks,
    conflicts: i.validation.conflicts,
    warnings: i.validation.warnings,
    holidays: i.holidays
      .filter((h) => h.store_id === null || h.store_id === s.store_id)
      .map((h) => ({ date: h.holiday_date, name: h.name })),
    names: {
      department: Object.fromEntries(i.departments.map((d) => [d.id, d.name])),
      shift: Object.fromEntries(i.shifts.map((x) => [x.id, x.name])),
      role: Object.fromEntries(i.roles.map((r) => [r.id, r.name])),
    },
  }
}
