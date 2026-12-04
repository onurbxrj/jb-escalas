/**
 * Oráculo INDEPENDENTE para auditar o motor: reimplementa as regras obrigatórias do zero,
 * sem reutilizar o validador do motor (um erro compartilhado passaria despercebido).
 */
import type { Entry, GenerationInput, Warning, WorkRule } from '../types'

const DAY = 86_400_000
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const plusDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY)
/** 0 = segunda … 6 = domingo */
export const dow = (d: string) => (new Date(toMs(d)).getUTCDay() + 6) % 7
/** posto do dia (setor, função): o gravado na entrada, senão o do cadastro */
const postIn = (emp: { departmentId: string; jobRoleId: string }, e: Entry) => [e.departmentId ?? emp.departmentId, e.jobRoleId ?? emp.jobRoleId] as const

export const days = (a: string, b: string) => {
  const out: string[] = []
  for (let d = a; d <= b; d = plusDays(d, 1)) out.push(d)
  return out
}

export function oracleViolations(input: GenerationInput, entries: Entry[], rangeStart: string, rangeEnd: string, rule: WorkRule): string[] {
  const v: string[] = []
  const range = days(rangeStart, rangeEnd)
  const shiftById = new Map(input.shifts.map((s) => [s.id, s]))
  const active = input.employees.filter((e) => e.active)
  const activeIds = new Set(active.map((e) => e.id))

  for (const e of entries) if (!activeIds.has(e.employeeId)) v.push(`entrada para inativo/desconhecido ${e.employeeId}`)

  for (const emp of active) {
    const mine = entries.filter((e) => e.employeeId === emp.id)
    const byDate = new Map<string, Entry>()
    for (const e of mine) {
      if (byDate.has(e.date)) v.push(`${emp.id} duplicado em ${e.date}`)
      byDate.set(e.date, e)
    }
    for (const d of range) if (!byDate.has(d)) v.push(`${emp.id} sem entrada em ${d}`)
    for (const e of mine) {
      if (e.kind !== 'trabalho') continue
      const [dept, role] = postIn(emp, e)
      const allowed = (dept === emp.departmentId && role === emp.jobRoleId) || (emp.roles ?? []).some((p) => p.departmentId === dept && p.jobRoleId === role)
      if (!allowed) v.push(`${emp.id} em posto não habilitado (${dept}/${role}) em ${e.date}`)
    }

    const hist = new Map(input.history.filter((h) => h.employeeId === emp.id).map((h) => [h.date, h]))
    const ext = new Map((input.external ?? []).filter((h) => h.employeeId === emp.id && h.kind === 'trabalho').map((h) => [h.date, h]))
    const own = (d: string) => byDate.get(d) ?? hist.get(d)
    // trabalho em outra loja conta como trabalhado (semana, descanso, dias seguidos, domingos)
    const at = (d: string) => (own(d)?.kind === 'trabalho' ? own(d) : (ext.get(d) ?? own(d)))
    const works = (d: string) => at(d)?.kind === 'trabalho'
    for (const d of range) if (byDate.get(d)?.kind === 'trabalho' && ext.has(d)) v.push(`${emp.id} trabalha aqui e em outra loja em ${d}`)
    const absenceOn = (d: string) =>
      input.absences.find((a) => a.employeeId === emp.id && a.startDate <= d && d <= a.endDate)

    for (const d of range) {
      const e = byDate.get(d)
      if (!e) continue
      const abs = absenceOn(d)
      if (abs && e.kind !== abs.kind) v.push(`${emp.id} ausente (${abs.kind}) em ${d} mas marcado ${e.kind}`)
      if (e.kind !== 'trabalho') continue
      if (emp.fixedDaysOff.includes(dow(d))) v.push(`${emp.id} trabalha na folga fixa ${d}`)
      const s = e.shiftId ? shiftById.get(e.shiftId) : undefined
      if (!s) v.push(`${emp.id} turno inexistente ${d}`)
      if (s && emp.allowedShiftIds.length && !emp.allowedShiftIds.includes(s.id)) v.push(`${emp.id} turno não permitido ${d}`)
      if (e.start === undefined || e.end === undefined) { v.push(`${emp.id} sem horário ${d}`); continue }
      const net = e.end - e.start - (e.breakMinutes ?? 0)
      if (net > rule.dailyMaxMinutes) v.push(`${emp.id} excede diária ${d}`)
      if ((e.breakMinutes ?? 0) < rule.minBreakMinutes) v.push(`${emp.id} intervalo curto ${d}`)
    }

    // semanas
    for (let i = 0; i < range.length; i += 7) {
      const wk = range.slice(i, i + 7)
      const w = wk.filter(works)
      const mins = w.reduce((s, d) => { const e = at(d)!; return s + (e.end! - e.start! - (e.breakMinutes ?? 0)) }, 0)
      if (w.length > rule.workDays) v.push(`${emp.id} ${w.length} dias na semana ${wk[0]}`)
      if (mins > Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes)) v.push(`${emp.id} ${mins} min na semana ${wk[0]} (teto ${Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes)})`)
    }

    // descanso entre jornadas (inclui o último dia do histórico)
    for (const d of range) {
      const today = at(d)
      const prev = at(plusDays(d, -1))
      if (today?.kind === 'trabalho' && prev?.kind === 'trabalho' && prev.end !== undefined && today.start !== undefined) {
        if (today.start + 1440 - prev.end < rule.minRestBetweenShiftsMinutes) v.push(`${emp.id} descanso curto antes de ${d}`)
      }
    }

    // dias consecutivos (inclui histórico)
    let run = 0
    for (const d of days(plusDays(rangeStart, -30), rangeEnd)) {
      run = works(d) ? run + 1 : 0
      if (run > rule.maxConsecutiveDays && d >= rangeStart) { v.push(`${emp.id} ${run} dias seguidos até ${d}`); run = 0 }
    }

    // rodízio de domingos: em N domingos seguidos, pelo menos 1 de folga
    for (const d of range) {
      if (dow(d) !== 6 || !works(d)) continue
      let all = true
      for (let k = 1; k < rule.sundayOffEveryWeeks; k++) if (!works(plusDays(d, -7 * k))) all = false
      if (all) v.push(`${emp.id} ${rule.sundayOffEveryWeeks} domingos seguidos até ${d}`)
    }
  }
  return v
}

/** Faltas de cobertura recalculadas de forma independente (alocação gulosa: postos por função primeiro). */
export function oracleMissing(input: GenerationInput, entries: Entry[], rangeStart: string, rangeEnd: string): number {
  const empById = new Map(input.employees.map((e) => [e.id, e]))
  let missing = 0
  for (const d of days(rangeStart, rangeEnd)) {
    const rows = input.coverages.filter((c) => c.weekday === dow(d) && c.minCount > 0).sort((a, b) => Number(b.jobRoleId !== null) - Number(a.jobRoleId !== null))
    const used = new Set<string>()
    for (const r of rows) {
      const cands = entries.filter((e) => {
        const emp = empById.get(e.employeeId)
        if (!emp || e.date !== d || e.kind !== 'trabalho' || e.shiftId !== r.shiftId || used.has(e.employeeId)) return false
        const [dept, role] = postIn(emp, e)
        return dept === r.departmentId && (r.jobRoleId === null || role === r.jobRoleId)
      })
      const take = cands.slice(0, r.minCount)
      take.forEach((t) => used.add(t.employeeId))
      missing += r.minCount - take.length
    }
  }
  return missing
}

/** Faltas nos horários de pico, recalculadas do zero (data específica substitui a recorrente do setor). */
export function oraclePeakMissing(input: GenerationInput, entries: Entry[], rangeStart: string, rangeEnd: string): number {
  let missing = 0
  for (const d of days(rangeStart, rangeEnd)) {
    for (const p of input.peaks ?? []) {
      const hasSpecial = (input.peaks ?? []).some((q) => q.date === d && q.departmentId === p.departmentId)
      const applies = p.date !== null ? p.date === d : p.weekday === dow(d) && !hasSpecial
      if (!applies) continue
      let present = 0
      for (const emp of input.employees) {
        if (!emp.active) continue
        const e = entries.find((x) => x.employeeId === emp.id && x.date === d)
        if (e && postIn(emp, e)[0] === p.departmentId && e.kind === 'trabalho' && e.start !== undefined && e.end !== undefined && !(e.start > p.start) && !(e.end < p.end)) present++
      }
      if (present < p.minCount) missing += p.minCount - present
    }
  }
  return missing
}

/**
 * Regras do folguista, conferidas do zero:
 *  - dia fixo em outra loja nunca é trabalhado aqui;
 *  - na origem com a semana reservada, só trabalha nos dias fixos da origem;
 *  - em loja coberta, dia livre trabalhado precisa ter falta (cobertura ou pico) sem ele;
 *  - dia fixo daqui é trabalhado, salvo ausência, trabalho em outra loja ou aviso FOLGUISTA_FIXO na data.
 */
export function oracleFloaterViolations(input: GenerationInput, entries: Entry[], warnings: Warning[], rangeStart: string, rangeEnd: string): string[] {
  const v: string[] = []
  for (const emp of input.employees) {
    const f = emp.floater
    if (!f || !emp.active) continue
    for (const d of days(rangeStart, rangeEnd)) {
      const wd = dow(d)
      const weekStart = plusDays(d, -wd)
      const worked = entries.some((e) => e.employeeId === emp.id && e.date === d && e.kind === 'trabalho')
      const fixedHere = f.fixedHere.includes(wd)
      if (worked && f.fixedElsewhere.includes(wd)) v.push(`${emp.id} trabalhou aqui em ${d}, dia fixo em outra loja`)
      if (worked && !fixedHere && f.here === 'origem' && !f.completeWeeks.includes(weekStart)) v.push(`${emp.id} usou em ${d} um dia reservado às lojas cobertas`)
      if (worked && !fixedHere && f.here === 'coberta') {
        const without = entries.filter((e) => !(e.employeeId === emp.id && e.date === d))
        if (oracleMissing(input, without, d, d) + oraclePeakMissing(input, without, d, d) === 0) v.push(`${emp.id} trabalhou em ${d} na loja coberta sem falta de gente`)
      }
      if (!worked && fixedHere) {
        const away = (input.absences ?? []).some((a) => a.employeeId === emp.id && a.startDate <= d && d <= a.endDate)
        const elsewhere = (input.external ?? []).some((x) => x.employeeId === emp.id && x.date === d && x.kind === 'trabalho')
        const warned = warnings.some((w) => w.code === 'FOLGUISTA_FIXO' && w.employeeId === emp.id && w.date === d)
        if (!away && !elsewhere && !warned) v.push(`${emp.id} faltou ao dia fixo ${d} sem aviso`)
      }
    }
  }
  return v
}
