import { addDays, eachDay, weekdayMon0 } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { scheduleForWeek } from '@/domain/calculations/weeks'
import type { Absence, Employee, Entry } from '@/domain/scheduling/types'

/** Retorno de floater_context (só o necessário, sem telefone nem observações). */
export interface FloaterContext {
  floaters: {
    id: string
    full_name: string
    store_id: string
    department_id: string
    job_role_id: string
    weekly_minutes: number
    fixed_days_off: number[]
    preferred_days_off: number[]
    work_rule_id: string | null
    status: string
    default_shift_id: string | null
    cover_store_ids: string[]
    fixed: { weekday: number; store_id: string }[]
    roles: { department_id: string; job_role_id: string }[]
  }[]
  stores: { id: string; name: string }[]
  schedules: { id: string; store_id: string; period_start: string; period_end: string; status: string; version: number }[]
  entries: {
    schedule_id: string
    employee_id: string
    date: string
    kind: string
    shift_id: string | null
    start_minutes: number | null
    end_minutes: number | null
    break_minutes: number | null
  }[]
  absences: { employee_id: string; kind: string; start_date: string; end_date: string }[]
}

/** Resumo para o assistente: onde a pessoa trabalha e o que falta gerar antes. */
export interface FloaterSummary {
  id: string
  name: string
  here: 'origem' | 'coberta'
  homeName: string
  coverNames: string[]
  /** "ter na VK", "qui aqui" */
  fixed: { weekday: number; storeName: string; here: boolean }[]
  /** só na origem: lojas cobertas sem escala em alguma semana do período */
  pendingStores: string[]
}

export interface FloaterApplied {
  employees: Employee[]
  /** trabalho nas outras lojas (21 dias antes até o fim), pela escala que vale em cada semana */
  external: Entry[]
  /** "Em outra loja" (trabalho lá ou dia fixo lá) + ausências do cadastro do folguista */
  absences: Absence[]
  summaries: FloaterSummary[]
}

const HISTORY_DAYS = 21

/** Converte o contexto dos folguistas no que a escala da loja `storeId` precisa para o intervalo (semanas completas). */
export function applyFloaters(c: FloaterContext, storeId: string, range: { start: DateStr; end: DateStr }): FloaterApplied {
  const storeName = (id: string) => c.stores.find((s) => s.id === id)?.name ?? 'outra loja'
  const weeksFrom = (from: DateStr) => {
    const out: DateStr[] = []
    for (let ws = from; ws <= range.end; ws = addDays(ws, 7)) out.push(ws)
    return out
  }
  const periodWeeks = weeksFrom(range.start)
  const allWeeks = weeksFrom(addDays(range.start, -HISTORY_DAYS))
  const employees: Employee[] = []
  const external: Entry[] = []
  const absences: Absence[] = []
  const summaries: FloaterSummary[] = []

  for (const f of c.floaters) {
    const here = f.store_id === storeId ? 'origem' : 'coberta'
    const others = [f.store_id, ...f.cover_store_ids].filter((s) => s !== storeId)

    // trabalho nas outras lojas, semana a semana, pela escala que vale (aprovada > revisão > rascunho)
    const mine: { entry: Entry; store: string }[] = []
    for (const ws of allWeeks) {
      for (const s of others) {
        const sch = scheduleForWeek(c.schedules, s, ws)
        if (!sch) continue
        for (const e of c.entries) {
          if (e.schedule_id !== sch.id || e.employee_id !== f.id || e.kind !== 'trabalho' || e.date < ws || e.date > addDays(ws, 6)) continue
          mine.push({
            store: s,
            entry: { employeeId: f.id, date: e.date, kind: 'trabalho', shiftId: e.shift_id, start: e.start_minutes ?? undefined, end: e.end_minutes ?? undefined, breakMinutes: e.break_minutes ?? undefined },
          })
        }
      }
    }
    mine.sort((a, b) => a.entry.date.localeCompare(b.entry.date))
    external.push(...mine.map((m) => m.entry))

    // dias em outra loja dentro do intervalo: o trabalho lançado lá, senão o dia fixo de lá
    const awayOn = new Map<DateStr, string>()
    for (const m of mine) if (m.entry.date >= range.start && m.entry.date <= range.end) awayOn.set(m.entry.date, storeName(m.store))
    // de férias/afastado, o dia fixo de lá não acontece: vale a ausência do cadastro
    const absentOn = (d: DateStr) => c.absences.some((a) => a.employee_id === f.id && a.start_date <= d && d <= a.end_date)
    for (const d of eachDay(range.start, range.end)) {
      const fixed = f.fixed.find((x) => x.weekday === weekdayMon0(d) && x.store_id !== storeId)
      if (fixed && !awayOn.has(d) && !absentOn(d)) awayOn.set(d, storeName(fixed.store_id))
    }
    for (const [d, name] of [...awayOn].sort(([a], [b]) => a.localeCompare(b))) absences.push({ employeeId: f.id, kind: 'outra_loja', startDate: d, endDate: d, note: name })
    // na loja coberta, o cadastro de ausências da pessoa não é visível: vem daqui
    if (here === 'coberta') {
      for (const a of c.absences.filter((x) => x.employee_id === f.id)) {
        absences.push({ employeeId: f.id, kind: a.kind as Absence['kind'], startDate: a.start_date, endDate: a.end_date })
      }
    }

    // origem: a semana completa só quando todas as cobertas já têm escala nela
    const pendingStores: Record<DateStr, string[]> = {}
    const completeWeeks: DateStr[] = []
    if (here === 'origem') {
      for (const ws of periodWeeks) {
        const missing = f.cover_store_ids.filter((s) => !scheduleForWeek(c.schedules, s, ws)).map(storeName)
        if (missing.length === 0) completeWeeks.push(ws)
        else pendingStores[ws] = missing
      }
    }

    employees.push({
      id: f.id,
      name: f.full_name,
      departmentId: f.department_id,
      jobRoleId: f.job_role_id,
      weeklyMinutes: f.weekly_minutes,
      fixedDaysOff: f.fixed_days_off,
      preferredDaysOff: f.preferred_days_off,
      allowedShiftIds: [], // turnos de cada loja: vale qualquer turno da loja gerada
      defaultShiftId: here === 'origem' ? f.default_shift_id : null,
      ruleId: f.work_rule_id,
      active: f.status === 'ativo',
      floater: {
        here,
        fixedHere: f.fixed.filter((x) => x.store_id === storeId).map((x) => x.weekday),
        fixedElsewhere: f.fixed.filter((x) => x.store_id !== storeId).map((x) => x.weekday),
        completeWeeks,
        ...(here === 'origem' && Object.keys(pendingStores).length > 0 && { pendingStores }),
      },
      ...(f.roles.length > 0 && { roles: f.roles.map((r) => ({ departmentId: r.department_id, jobRoleId: r.job_role_id })) }),
    })
    summaries.push({
      id: f.id,
      name: f.full_name,
      here,
      homeName: storeName(f.store_id),
      coverNames: f.cover_store_ids.map(storeName),
      fixed: f.fixed.map((x) => ({ weekday: x.weekday, storeName: storeName(x.store_id), here: x.store_id === storeId })),
      pendingStores: [...new Set(Object.values(pendingStores).flat())],
    })
  }
  return { employees, external, absences, summaries }
}
