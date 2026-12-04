import { addDays, expandToFullWeeks } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import type {
  Deficit,
  Employee,
  Entry,
  GenerationInput,
  GenerationResult,
  Peak,
  PeakCell,
  ScheduleContext,
  Violation,
  Warning,
  WorkRule,
} from '@/domain/scheduling/types'
import { peakMissing } from '@/domain/validation/peaks'
import type { DateRange } from '@/domain/validation/validateSchedule'
import { supabase } from '@/lib/supabase'
import { listPeaks, listStoreHours, unwrap } from './db'
import type { EmployeeRow, ScheduleRow } from './db'
import { snapshotsOf, toAbsence, toCoverage, toEmployee, toEntry, toPeak, toRule, toShift, toStoreHour } from './mappers'

export const HISTORY_DAYS = 21

/** Nomes de quem criou/aprovou escalas (a função do banco só devolve o que o usuário pode ver). */
export async function profileNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))]
  const people = new Map<string, string>()
  if (unique.length) {
    const { data } = await supabase.rpc('profile_names', { p_ids: unique })
    for (const p of data ?? []) people.set(p.id, p.full_name)
  }
  return people
}

export async function listSchedules(storeId?: string) {
  const q = supabase.from('schedules').select('*').is('deleted_at', null).order('period_start', { ascending: false }).order('version', { ascending: false })
  return unwrap(await (storeId ? q.eq('store_id', storeId) : q))
}

/** Histórico aprovado dos funcionários nos 21 dias anteriores ao intervalo. */
async function loadHistory(employeeIds: string[], rangeStart: DateStr): Promise<Entry[]> {
  if (employeeIds.length === 0) return []
  const from = addDays(rangeStart, -HISTORY_DAYS)
  const to = addDays(rangeStart, -1)
  const rows = unwrap(
    await supabase
      .from('schedule_entries')
      .select('*, schedules!inner(status, period_start, period_end)')
      .in('employee_id', employeeIds)
      .gte('date', from)
      .lte('date', to)
      .eq('schedules.status', 'aprovada'),
  )
  return rows
    .filter((r) => r.date >= r.schedules.period_start && r.date <= r.schedules.period_end)
    .map((r) => toEntry(r))
}

/** Acrescenta os pares setor + função extras (folguista) de cada funcionário. */
async function attachRoles(employees: Employee[]): Promise<Employee[]> {
  if (employees.length === 0) return employees
  const rows = unwrap(await supabase.from('employee_extra_roles').select('employee_id, department_id, job_role_id').in('employee_id', employees.map((e) => e.id)))
  if (rows.length === 0) return employees
  return employees.map((e) => {
    const roles = rows.filter((r) => r.employee_id === e.id).map((r) => ({ departmentId: r.department_id, jobRoleId: r.job_role_id }))
    return roles.length ? { ...e, roles } : e
  })
}

/** Regras que valem no intervalo e se aplicam à equipe (padrão + próprias dos funcionários). */
export function relevantRules(rules: WorkRule[], employees: Employee[], range: DateRange): WorkRule[] {
  const own = new Set(employees.map((e) => e.ruleId).filter((x): x is string => !!x))
  return rules.filter(
    (r) => r.validFrom <= range.rangeEnd && (r.validTo === null || r.validTo >= range.rangeStart) && (r.isDefault || own.has(r.id)),
  )
}

export interface LoadedInput {
  input: GenerationInput
  employeeRows: EmployeeRow[]
}

/** Monta a entrada do motor com dados reais da loja (nada de dados fixos no código). */
export async function buildGenerationInput(
  storeId: string,
  periodStart: DateStr,
  periodEnd: DateStr,
  opts: { excludeEmployeeIds?: string[]; maxIterations?: number } = {},
): Promise<LoadedInput> {
  const range = expandToFullWeeks(periodStart, periodEnd)
  const [empRows, shiftRows, covRows, ruleRows, hourRows, peakRows] = await Promise.all([
    supabase.from('employees').select('*').eq('store_id', storeId).then(unwrap),
    supabase.from('shifts').select('*').eq('store_id', storeId).eq('active', true).then(unwrap),
    supabase.from('coverage_requirements').select('*').eq('store_id', storeId).then(unwrap),
    supabase.from('work_rules').select('*').eq('active', true).then(unwrap),
    listStoreHours(storeId),
    listPeaks(storeId),
  ])
  const excluded = new Set(opts.excludeEmployeeIds ?? [])
  const employeeRows = empRows.filter((e) => !excluded.has(e.id))
  const employees = await attachRoles(employeeRows.map(toEmployee))
  const ids = employeeRows.map((e) => e.id)
  const absRows = ids.length
    ? unwrap(
        await supabase
          .from('employee_unavailability')
          .select('*')
          .in('employee_id', ids)
          .lte('start_date', range.end)
          .gte('end_date', range.start),
      )
    : []
  const history = await loadHistory(ids, range.start)
  const rules = relevantRules(ruleRows.map(toRule), employees, { rangeStart: range.start, rangeEnd: range.end })
  return {
    employeeRows,
    input: {
      employees,
      shifts: shiftRows.map(toShift),
      rules,
      absences: absRows.map(toAbsence),
      coverages: covRows.map(toCoverage),
      storeHours: hourRows.map(toStoreHour),
      peaks: peakRows.map(toPeak),
      history,
      periodStart,
      periodEnd,
      maxIterations: opts.maxIterations,
    },
  }
}

export interface ValidationSnapshot {
  conflicts: Violation[]
  deficits: Deficit[]
  peaks: PeakCell[]
  warnings: Warning[]
}

function entryToRow(scheduleId: string, e: Entry, emp: EmployeeRow | undefined, nameFallback: string) {
  return {
    schedule_id: scheduleId,
    employee_id: e.employeeId,
    employee_name: emp?.full_name ?? nameFallback,
    // posto do dia (folguista em outra função) ou o do cadastro
    department_id: e.departmentId ?? emp?.department_id ?? null,
    job_role_id: e.jobRoleId ?? emp?.job_role_id ?? null,
    date: e.date,
    kind: e.kind,
    shift_id: e.kind === 'trabalho' ? (e.shiftId ?? null) : null,
    start_minutes: e.kind === 'trabalho' ? (e.start ?? null) : null,
    end_minutes: e.kind === 'trabalho' ? (e.end ?? null) : null,
    break_minutes: e.kind === 'trabalho' ? (e.breakMinutes ?? null) : null,
    note: e.note ?? null,
  }
}

/** Grava a escala gerada como rascunho (inclusive incompleta) com snapshot das regras e validação. */
export async function saveGeneratedDraft(
  storeId: string,
  input: GenerationInput,
  result: GenerationResult,
  employeeRows: EmployeeRow[],
): Promise<string> {
  const empById = new Map(employeeRows.map((e) => [e.id, e]))
  const { data: maxV } = await supabase
    .from('schedules')
    .select('version')
    .eq('store_id', storeId)
    .eq('period_start', input.periodStart)
    .eq('period_end', input.periodEnd)
    .order('version', { ascending: false })
    .limit(1)
  const version = (maxV?.[0]?.version ?? 0) + 1
  const schedule = unwrap(
    await supabase
      .from('schedules')
      .insert({
        store_id: storeId,
        period_start: input.periodStart,
        period_end: input.periodEnd,
        version,
        rules_snapshot: JSON.parse(JSON.stringify({ rules: input.rules, capturedAt: new Date().toISOString() })),
        peaks_snapshot: JSON.parse(JSON.stringify(input.peaks ?? [])),
        generation_status: result.status,
      })
      .select('id')
      .single(),
  )
  const rows = result.entries.map((e) => entryToRow(schedule.id, e, empById.get(e.employeeId), 'Funcionário'))
  try {
    unwrap(await supabase.rpc('replace_schedule_entries', { p_schedule: schedule.id, p_entries: rows }))
  } catch (e) {
    await supabase.from('schedules').delete().eq('id', schedule.id) // não deixa rascunho vazio para trás
    throw e
  }
  await persistValidation(schedule.id, { conflicts: result.conflicts, deficits: result.deficits, peaks: result.peaks, warnings: result.warnings })
  return schedule.id
}

/** Salva o resultado da validação; só então a escala fica apta à aprovação (validated_at). */
export async function persistValidation(scheduleId: string, v: ValidationSnapshot) {
  unwrap(
    await supabase
      .from('schedules')
      .update({
        validation: JSON.parse(JSON.stringify(v)),
        hard_violation_count: v.conflicts.length,
        deficit_count: v.deficits.reduce((s, d) => s + d.missing, 0) + peakMissing(v.peaks),
        validated_at: new Date().toISOString(),
      })
      .eq('id', scheduleId)
      .select('id'),
  )
}

export interface EmployeeSnapshot {
  name: string
  departmentId: string | null
  jobRoleId: string | null
}

export interface LoadedSchedule {
  schedule: ScheduleRow
  entries: Entry[]
  /** nome/setor/função gravados na escala (preservam o histórico mesmo após transferências) */
  snapshots: Map<string, EmployeeSnapshot>
  /** quem criou e quem aprovou, quando o usuário pode ver */
  people: Map<string, string>
  ctx: ScheduleContext
  range: DateRange
  /** funcionários ativos da loja (podem ser incluídos no rascunho) */
  storeEmployees: Employee[]
}

export async function loadSchedule(id: string): Promise<LoadedSchedule> {
  const schedule = unwrap(await supabase.from('schedules').select('*').eq('id', id).single())
  if (schedule.deleted_at) throw new Error('Esta escala foi excluída.')
  const entryRows = unwrap(await supabase.from('schedule_entries').select('*').eq('schedule_id', id).order('date'))
  const range = expandToFullWeeks(schedule.period_start, schedule.period_end)
  const storeRows = unwrap(await supabase.from('employees').select('*').eq('store_id', schedule.store_id).eq('status', 'ativo').order('full_name'))
  const inSchedule = [...new Set(entryRows.map((e) => e.employee_id))]
  // ausências e histórico também de quem ainda pode ser incluído
  const ids = [...new Set([...inSchedule, ...storeRows.map((e) => e.id)])]
  const [empRows, shiftRows, covRows, hourRows] = await Promise.all([
    inSchedule.length ? supabase.from('employees').select('*').in('id', inSchedule).then(unwrap) : Promise.resolve([] as EmployeeRow[]),
    supabase.from('shifts').select('*').eq('store_id', schedule.store_id).then(unwrap),
    supabase.from('coverage_requirements').select('*').eq('store_id', schedule.store_id).then(unwrap),
    listStoreHours(schedule.store_id),
  ])
  const absRows = ids.length
    ? unwrap(await supabase.from('employee_unavailability').select('*').in('employee_id', ids).lte('start_date', range.end).gte('end_date', range.start))
    : []
  const history = await loadHistory(ids, range.start)
  const snapshotRules = ((schedule.rules_snapshot as { rules?: WorkRule[] } | null)?.rules ?? []) as WorkRule[]
  const snapshots: Map<string, EmployeeSnapshot> = snapshotsOf(entryRows)
  const homeById = new Map(empRows.map((e) => [e.id, e]))
  const [withRolesCtx, withRolesStore] = await Promise.all([attachRoles(empRows.map(toEmployee)), attachRoles(storeRows.map(toEmployee))])
  const people = await profileNames([schedule.created_by, schedule.approved_by])
  return {
    schedule,
    entries: entryRows.map((r) => toEntry(r, homeById.get(r.employee_id))),
    snapshots,
    people,
    range: { rangeStart: range.start, rangeEnd: range.end },
    storeEmployees: withRolesStore,
    ctx: {
      employees: withRolesCtx,
      shifts: shiftRows.map(toShift),
      rules: snapshotRules,
      absences: absRows.map(toAbsence),
      coverages: covRows.map(toCoverage),
      storeHours: hourRows.map(toStoreHour),
      peaks: (schedule.peaks_snapshot as Peak[] | null) ?? [], // o pico do momento em que foi gerada
      history,
    },
  }
}

/** Substitui as entradas do rascunho pelas editadas e grava a validação correspondente. */
export async function saveEditedDraft(scheduleId: string, entries: Entry[], loaded: LoadedSchedule, validation: ValidationSnapshot) {
  const rows = entries.map((e) => {
    const emp = [...loaded.ctx.employees, ...loaded.storeEmployees].find((x) => x.id === e.employeeId)
    return {
      ...entryToRow(scheduleId, e, undefined, loaded.snapshots.get(e.employeeId)?.name ?? emp?.name ?? 'Funcionário'),
      department_id: e.departmentId ?? emp?.departmentId ?? null,
      job_role_id: e.jobRoleId ?? emp?.jobRoleId ?? null,
    }
  })
  // troca atômica: se algo falhar, as entradas anteriores permanecem
  unwrap(await supabase.rpc('replace_schedule_entries', { p_schedule: scheduleId, p_entries: rows }))
  await persistValidation(scheduleId, validation)
}

export const approveSchedule = async (id: string, justification: string | null) =>
  unwrap(await supabase.rpc('approve_schedule', { p_id: id, p_justification: justification ?? undefined }))

export const createRevision = async (id: string) =>
  unwrap(await supabase.rpc('create_revision', { p_id: id })) as unknown as string

export const sendToReview = async (id: string) =>
  unwrap(await supabase.from('schedules').update({ status: 'em_revisao' }).eq('id', id).select('id'))

/** Exclusão lógica de rascunho, escala em revisão ou cancelada (aprovadas são histórico). */
export const deleteSchedule = async (id: string) => unwrap(await supabase.rpc('delete_schedule', { p_id: id }))

/** Escalas que podem ser excluídas. */
export const DELETABLE_STATUS = ['rascunho', 'em_revisao', 'cancelada']

export const cancelSchedule = async (id: string) =>
  unwrap(await supabase.from('schedules').update({ status: 'cancelada' }).eq('id', id).select('id'))
