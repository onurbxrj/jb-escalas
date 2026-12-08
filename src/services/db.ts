import { formatHHMM } from '@/domain/calculations/time'
import type { Peak } from '@/domain/scheduling/types'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

type Tables = Database['public']['Tables']
export type Row<T extends keyof Tables> = Tables[T]['Row']
export type Insert<T extends keyof Tables> = Tables[T]['Insert']

export type Store = Row<'stores'>
export type StoreHour = Row<'store_hours'>
export type Department = Row<'departments'>
export type JobRole = Row<'job_roles'>
export type ShiftRow = Row<'shifts'>
export type EmployeeRow = Row<'employees'>
export type UnavailabilityRow = Row<'employee_unavailability'>
export type PeakRow = Row<'store_peaks'>
export type CoverageRow = Row<'coverage_requirements'>
export type WorkRuleRow = Row<'work_rules'>
export type ScheduleRow = Row<'schedules'>
export type ScheduleEntryRow = Row<'schedule_entries'>
export type ProfileRow = Row<'profiles'>

/** Lança erro com a mensagem do banco; devolve os dados. */
export function unwrap<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}

// ---------- lojas ----------
export const listStores = async () =>
  unwrap(await supabase.from('stores').select('*').order('name'))

export const getStore = async (id: string) =>
  unwrap(await supabase.from('stores').select('*').eq('id', id).single())

export const listStoreHours = async (storeId: string) =>
  unwrap(await supabase.from('store_hours').select('*').eq('store_id', storeId).order('weekday'))

export interface HourInput {
  weekday: number
  is_open: boolean
  open_time: string | null
  close_time: string | null
}

export async function saveStore(
  id: string | null,
  values: { name: string; code: string; manager_name: string | null; notes: string | null; active: boolean },
  hours: HourInput[],
): Promise<string> {
  let storeId = id
  if (id) {
    unwrap(await supabase.from('stores').update(values).eq('id', id).select())
  } else {
    storeId = unwrap(await supabase.from('stores').insert(values).select('id').single()).id
  }
  await saveStoreHours(storeId as string, hours)
  return storeId as string
}

/** Grava os 7 dias de uma vez (upsert por loja + dia). Dia fechado fica sem horário. */
export async function saveStoreHours(storeId: string, hours: HourInput[]) {
  const rows = hours.map((h) => ({
    store_id: storeId,
    weekday: h.weekday,
    is_open: h.is_open,
    open_time: h.is_open ? h.open_time : null,
    close_time: h.is_open ? h.close_time : null,
  }))
  unwrap(await supabase.from('store_hours').upsert(rows, { onConflict: 'store_id,weekday' }).select())
}

export const setStoreActive = async (id: string, active: boolean) =>
  unwrap(await supabase.from('stores').update({ active }).eq('id', id).select())

// ---------- setores e funções ----------
export const listDepartments = async () =>
  unwrap(await supabase.from('departments').select('*').order('name'))
export const listJobRoles = async () => unwrap(await supabase.from('job_roles').select('*').order('name'))

export const saveDepartment = async (id: string | null, v: { name: string; active: boolean }) =>
  id
    ? unwrap(await supabase.from('departments').update(v).eq('id', id).select())
    : unwrap(await supabase.from('departments').insert(v).select())

export const saveJobRole = async (
  id: string | null,
  v: { name: string; department_id: string | null; active: boolean },
) =>
  id
    ? unwrap(await supabase.from('job_roles').update(v).eq('id', id).select())
    : unwrap(await supabase.from('job_roles').insert(v).select())

// ---------- turnos ----------
export const listShifts = async (storeId?: string) => {
  const q = supabase.from('shifts').select('*').order('start_time')
  return unwrap(await (storeId ? q.eq('store_id', storeId) : q))
}

export const saveShift = async (
  id: string | null,
  v: {
    store_id: string
    name: string
    start_time: string
    end_time: string
    break_minutes: number
    active: boolean
  },
) =>
  id
    ? unwrap(await supabase.from('shifts').update(v).eq('id', id).select())
    : unwrap(await supabase.from('shifts').insert(v).select())

/** Exclusão lógica: o turno some das telas, sai da cobertura e dos cadastros; escalas antigas o mantêm. */
export const deleteShift = async (id: string) => unwrap(await supabase.rpc('delete_shift', { p_id: id }))

// ---------- funcionários ----------
export const listEmployees = async (storeId?: string) => {
  const q = supabase.from('employees').select('*').order('full_name')
  return unwrap(await (storeId ? q.eq('store_id', storeId) : q))
}

export type EmployeeInput = Omit<Insert<'employees'>, 'id' | 'created_at' | 'updated_at'>

export const saveEmployee = async (id: string | null, v: EmployeeInput) =>
  id
    ? unwrap(await supabase.from('employees').update(v).eq('id', id).select())
    : unwrap(await supabase.from('employees').insert(v).select())

export const setEmployeeStatus = async (id: string, status: 'ativo' | 'inativo') =>
  unwrap(await supabase.from('employees').update({ status }).eq('id', id).select('id'))

export const listUnavailability = async (employeeId?: string) => {
  const q = supabase.from('employee_unavailability').select('*').order('start_date', { ascending: false })
  return unwrap(await (employeeId ? q.eq('employee_id', employeeId) : q))
}

export const addUnavailability = async (v: Insert<'employee_unavailability'>) =>
  unwrap(await supabase.from('employee_unavailability').insert(v).select())

export const removeUnavailability = async (id: string) =>
  unwrap(await supabase.from('employee_unavailability').delete().eq('id', id).select())

export const transferEmployee = async (employeeId: string, toStore: string, on: string, notes: string | null) =>
  unwrap(await supabase.rpc('transfer_employee', { p_employee: employeeId, p_to_store: toStore, p_on: on, p_notes: notes ?? undefined }))

// ---------- cobertura ----------
export const listPeaks = async (storeId: string) =>
  unwrap(await supabase.from('store_peaks').select('*').eq('store_id', storeId).order('weekday').order('peak_date').order('start_time'))
/** Troca todos os picos da loja numa única operação. */
export const replacePeaks = async (storeId: string, peaks: Peak[]) =>
  unwrap(
    await supabase.rpc('replace_peaks', {
      p_store: storeId,
      p_rows: peaks.map((p) => ({ department_id: p.departmentId, weekday: p.weekday, peak_date: p.date, start_time: formatHHMM(p.start), end_time: formatHHMM(p.end), min_count: p.minCount })),
    }),
  )

/** Configuração de folguista (lojas cobertas, dias fixos e funções extras). */
export interface FloaterConfig {
  storeIds: string[]
  fixed: { weekday: number; storeId: string }[]
  roles: { departmentId: string; jobRoleId: string }[]
}
export async function getFloater(employeeId: string): Promise<FloaterConfig> {
  const [stores, fixed, roles] = await Promise.all([
    supabase.from('employee_cover_stores').select('store_id').eq('employee_id', employeeId).then(unwrap),
    supabase.from('employee_fixed_days').select('weekday, store_id').eq('employee_id', employeeId).order('weekday').then(unwrap),
    supabase.from('employee_extra_roles').select('department_id, job_role_id').eq('employee_id', employeeId).then(unwrap),
  ])
  return {
    storeIds: stores.map((s) => s.store_id),
    fixed: fixed.map((f) => ({ weekday: f.weekday, storeId: f.store_id })),
    roles: roles.map((r) => ({ departmentId: r.department_id, jobRoleId: r.job_role_id })),
  }
}
/** Grava tudo de uma vez (só administrador). */
export const setFloater = async (employeeId: string, v: FloaterConfig) =>
  unwrap(
    await supabase.rpc('set_floater', {
      p_employee: employeeId,
      p_stores: v.storeIds,
      p_fixed: v.fixed.map((f) => ({ weekday: f.weekday, store_id: f.storeId })),
      p_roles: v.roles.map((r) => ({ department_id: r.departmentId, job_role_id: r.jobRoleId })),
    }),
  )
/** Funcionários que são folguistas (para selos nas listas). */
export const listFloaterIds = async () => new Set(unwrap(await supabase.from('employee_cover_stores').select('employee_id')).map((r) => r.employee_id))

export const listCoverage = async (storeId: string) =>
  unwrap(await supabase.from('coverage_requirements').select('*').eq('store_id', storeId))

export async function replaceCoverage(
  storeId: string,
  rows: { weekday: number; department_id: string; job_role_id: string | null; shift_id: string; min_count: number }[],
) {
  // uma única operação no banco: ou grava tudo, ou não altera nada
  unwrap(await supabase.rpc('replace_coverage', { p_store: storeId, p_rows: rows.filter((r) => r.min_count > 0) }))
}

// ---------- regras ----------
export const listRules = async () => unwrap(await supabase.from('work_rules').select('*').order('valid_from', { ascending: false }))

export const saveRule = async (id: string | null, v: Insert<'work_rules'>) =>
  id
    ? unwrap(await supabase.from('work_rules').update(v).eq('id', id).select())
    : unwrap(await supabase.from('work_rules').insert(v).select())

// ---------- feriados ----------
export type HolidayRow = Row<'holidays'>
export const listHolidays = async () =>
  unwrap(await supabase.from('holidays').select('*').order('holiday_date'))
export const addHoliday = async (v: { holiday_date: string; name: string; store_id: string | null }) =>
  unwrap(await supabase.from('holidays').insert(v).select())
export const removeHoliday = async (id: string) =>
  unwrap(await supabase.from('holidays').delete().eq('id', id).select())

// ---------- usuários ----------
export const listProfiles = async () => unwrap(await supabase.from('profiles').select('*').order('full_name'))
export const listAccess = async () => unwrap(await supabase.from('user_store_access').select('*'))
export const setProfile = async (id: string, v: { role: 'admin' | 'manager'; active: boolean }) =>
  unwrap(await supabase.from('profiles').update(v).eq('id', id).select())
export interface NewUser {
  email: string
  password: string
  full_name: string
  role: 'admin' | 'manager'
  store_ids: string[]
}
/** Cria o usuário pela função do servidor (exige administrador); a chave secreta nunca vem ao navegador. */
export async function createUser(v: NewUser) {
  const { error } = await supabase.functions.invoke('create-user', { body: v })
  if (!error) return
  const res: unknown = (error as { context?: unknown }).context
  const body = res instanceof Response ? ((await res.json().catch(() => null)) as { error?: string } | null) : null
  throw new Error(body?.error ?? 'Não foi possível criar o usuário. Verifique a conexão e tente de novo.')
}
export const setAccess = async (userId: string, storeIds: string[]) =>
  unwrap(await supabase.rpc('set_user_store_access', { p_user: userId, p_stores: storeIds }))
