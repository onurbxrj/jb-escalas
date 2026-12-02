/** Gerador determinístico de cenários para auditoria do motor (semente fixa = reproduzível). */
import { makeRule, makeShift } from '../fixtures'
import type { Absence, Coverage, Employee, Entry, GenerationInput, Peak, Shift, WorkRule } from '../types'
import { days, oracleViolations, plusDays } from './oracle'

export function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: T[]): T => xs[Math.floor(next() * xs.length)] as T,
    chance: (p: number) => next() < p,
    shuffle: <T>(xs: T[]): T[] => {
      const a2 = [...xs]
      for (let i = a2.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[a2[i], a2[j]] = [a2[j] as T, a2[i] as T]
      }
      return a2
    },
  }
}
export type Rng = ReturnType<typeof rng>

export const START = '2026-03-02' // segunda-feira
export const SHIFTS: Shift[] = [
  makeShift('abertura', '07:00', '16:24'),
  makeShift('intermediario', '08:00', '17:24'),
  makeShift('fechamento', '09:36', '19:00'),
  makeShift('tarde', '12:00', '21:00'), // tarde -> abertura no dia seguinte = 10h (testa descanso de 11h)
]

export interface Scenario {
  input: GenerationInput
  rule: WorkRule
  label: string
}

/** Cenário aleatório: equipe, setores, folgas fixas, férias, jornadas parciais, histórico e regras variadas. */
export function randomScenario(r: Rng, id: number): Scenario {
  const weeks = r.int(1, 5)
  const rule = makeRule({
    minRestBetweenShiftsMinutes: r.pick([660, 660, 780]),
    sundayOffEveryWeeks: r.pick([2, 3, 3, 4]),
    requireConsecutiveDaysOff: r.chance(0.2),
    maxConsecutiveDays: r.pick([6, 6, 5]),
  })
  const shifts = r.shuffle(SHIFTS).slice(0, r.int(1, 4))
  const depts = r.chance(0.4) ? ['peixaria', 'caixa'] : ['peixaria']
  const n = r.int(2, 14)
  const employees: Employee[] = Array.from({ length: n }, (_, i) => ({
    id: `e${String(i).padStart(2, '0')}`,
    name: `Func ${i}`,
    departmentId: r.pick(depts),
    jobRoleId: r.chance(0.2) ? 'senior' : 'base',
    weeklyMinutes: r.pick([2640, 2640, 2640, 2400, 1800, 1200]),
    fixedDaysOff: r.chance(0.25) ? r.shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, r.int(1, 2)) : [],
    preferredDaysOff: r.chance(0.3) ? [r.int(0, 6)] : [],
    allowedShiftIds: r.chance(0.25) ? r.shuffle(shifts.map((s) => s.id)).slice(0, r.int(1, shifts.length)) : [],
    defaultShiftId: shifts[0]?.id ?? null,
    ruleId: null,
    active: !r.chance(0.08),
  }))
  const rangeEnd = plusDays(START, weeks * 7 - 1)
  const absences: Absence[] = []
  for (const e of employees) {
    if (r.chance(0.2)) {
      const s = plusDays(START, r.int(-3, weeks * 7 - 1))
      absences.push({ employeeId: e.id, kind: r.pick(['ferias', 'afastamento', 'indisponivel'] as const), startDate: s, endDate: plusDays(s, r.int(0, 10)) })
    }
  }
  const coverages: Coverage[] = []
  for (const dept of depts) {
    for (const s of shifts) {
      if (!r.chance(0.7)) continue
      const base = r.int(0, 3)
      for (let wd = 0; wd < 7; wd++) {
        const c = Math.max(0, base + r.int(-1, 1))
        if (c > 0) coverages.push({ weekday: wd, departmentId: dept, jobRoleId: r.chance(0.1) ? 'senior' : null, shiftId: s.id, minCount: c })
      }
    }
  }
  // histórico: uma semana anterior trabalhada de forma "pesada" para pressionar a transição
  const history: Entry[] = []
  if (r.chance(0.6)) {
    for (const e of employees) {
      const offs = r.shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, r.int(1, 2))
      const s = shifts[r.int(0, shifts.length - 1)] as Shift
      for (let i = 0; i < 7; i++) {
        const d = plusDays(START, i - 7)
        history.push(offs.includes(i) ? { employeeId: e.id, date: d, kind: 'folga' } : { employeeId: e.id, date: d, kind: 'trabalho', shiftId: s.id, start: s.start, end: s.end, breakMinutes: s.breakMinutes })
      }
      if (r.chance(0.5)) {
        // domingos anteriores trabalhados (pressiona o rodízio)
        for (let k = 2; k <= 3; k++) history.push({ employeeId: e.id, date: plusDays(START, -7 * k + 6), kind: 'trabalho', shiftId: s.id, start: s.start, end: s.end, breakMinutes: s.breakMinutes })
      }
    }
  }
  return {
    rule,
    label: `#${id} n=${n} sem=${weeks} turnos=${shifts.length} setores=${depts.length} hist=${history.length > 0}`,
    input: { employees, shifts, rules: [rule], absences, coverages, history, periodStart: START, periodEnd: rangeEnd },
  }
}

/**
 * Cenário com SOLUÇÃO PLANTADA: constrói uma escala válida e define a cobertura mínima a partir dela.
 * Logo, existe solução com cobertura total — o motor nunca pode dizer "inviável comprovado".
 */
export function plantedScenario(r: Rng, id: number, hard = false): Scenario | null {
  const weeks = hard ? r.int(2, 5) : r.int(1, 4)
  const rule = makeRule({ sundayOffEveryWeeks: hard ? 2 : r.pick([2, 3]), minRestBetweenShiftsMinutes: 660 })
  const shifts = r.shuffle(SHIFTS).slice(0, r.int(1, 3))
  const n = r.int(3, 12)
  const employees: Employee[] = Array.from({ length: n }, (_, i) => ({
    id: `p${String(i).padStart(2, '0')}`, name: `Plant ${i}`, departmentId: 'peixaria', jobRoleId: 'base',
    weeklyMinutes: r.pick([2640, 2640, 2400]),
    fixedDaysOff: hard ? (r.chance(0.4) ? [5, 6] : []) : r.chance(0.25) ? [r.int(0, 5)] : [],
    preferredDaysOff: [], allowedShiftIds: [], defaultShiftId: shifts[0]?.id ?? null, ruleId: null, active: true,
  }))
  const rangeEnd = plusDays(START, weeks * 7 - 1)
  const absences: Absence[] = []
  for (const e of employees) if (r.chance(0.15)) { const s = plusDays(START, r.int(0, weeks * 7 - 3)); absences.push({ employeeId: e.id, kind: 'ferias', startDate: s, endDate: plusDays(s, r.int(1, 6)) }) }
  const input: GenerationInput = { employees, shifts, rules: [rule], absences, coverages: [], history: [], periodStart: START, periodEnd: rangeEnd }

  for (let attempt = 0; attempt < 40; attempt++) {
    const entries: Entry[] = []
    for (const [i, e] of employees.entries()) {
      let prevEnd: number | null = null
      for (let w = 0; w < weeks; w++) {
        const wk = days(plusDays(START, 7 * w), plusDays(START, 7 * w + 6))
        const forced = new Set(e.fixedDaysOff)
        // rodízio: folga no domingo em 1 a cada N semanas, alternando entre funcionários
        if ((w + i) % rule.sundayOffEveryWeeks === 0) forced.add(6)
        const free = r.shuffle([0, 1, 2, 3, 4, 5, 6].filter((x) => !forced.has(x)))
        const offs = new Set([...forced, ...free].slice(0, Math.max(2, forced.size)))
        let mins = 0
        for (const [di, d] of wk.entries()) {
          const absent = absences.find((a) => a.employeeId === e.id && a.startDate <= d && d <= a.endDate)
          if (absent) { entries.push({ employeeId: e.id, date: d, kind: absent.kind }); prevEnd = null; continue }
          if (offs.has(di)) { entries.push({ employeeId: e.id, date: d, kind: 'folga' }); prevEnd = null; continue }
          const ok = r.shuffle(shifts).find((s) => (prevEnd === null || s.start + 1440 - prevEnd >= rule.minRestBetweenShiftsMinutes) && mins + s.netMinutes <= Math.min(e.weeklyMinutes, rule.weeklyMaxMinutes))
          if (!ok) { entries.push({ employeeId: e.id, date: d, kind: 'folga' }); prevEnd = null; continue }
          mins += ok.netMinutes
          prevEnd = ok.end
          entries.push({ employeeId: e.id, date: d, kind: 'trabalho', shiftId: ok.id, start: ok.start, end: ok.end, breakMinutes: ok.breakMinutes })
        }
      }
    }
    if (oracleViolations(input, entries, START, rangeEnd, rule).length > 0) continue
    // cobertura = mínimo, entre as semanas, do que a escala plantada entrega em cada (dia da semana, turno)
    const coverages: Coverage[] = []
    for (let wd = 0; wd < 7; wd++) {
      for (const s of shifts) {
        let min = Infinity
        for (let w = 0; w < weeks; w++) {
          const d = plusDays(START, 7 * w + wd)
          min = Math.min(min, entries.filter((e) => e.date === d && e.shiftId === s.id).length)
        }
        if (min > 0) coverages.push({ weekday: wd, departmentId: 'peixaria', jobRoleId: null, shiftId: s.id, minCount: min })
      }
    }
      return { rule, label: `plantado${hard ? "-duro" : ""} #${id} n=${n} sem=${weeks} turnos=${shifts.length}`, input: { ...input, coverages } }
  }
  return null
}

/** Acrescenta picos aleatórios a um cenário (semente própria: não altera os cenários já auditados). */
export function withRandomPeaks(r: Rng, s: Scenario): Scenario {
  const depts = [...new Set(s.input.employees.map((e) => e.departmentId))]
  const peaks: Peak[] = Array.from({ length: r.int(1, 3) }, () => {
    const start = r.pick([600, 660, 720, 840, 1020])
    const onDate = r.chance(0.3)
    return { departmentId: r.pick(depts), weekday: onDate ? null : r.int(0, 6), date: onDate ? plusDays(START, r.int(0, 6)) : null, start, end: start + r.pick([60, 120, 240]), minCount: r.int(1, 5) }
  })
  return { ...s, input: { ...s.input, peaks } }
}

/** Picos tirados de uma escala válida: existe solução que atende a todos. */
export function peaksFrom(r: Rng, s: Scenario, solution: Entry[]): Scenario {
  const peaks: Peak[] = []
  const end = plusDays(START, 27)
  for (const date of days(START, end)) {
    if (!r.chance(0.15)) continue
    const here = solution.filter((e) => e.date === date && e.kind === 'trabalho' && (e.start as number) <= 720 && (e.end as number) >= 900)
    if (here.length > 0) peaks.push({ departmentId: 'peixaria', weekday: null, date, start: 720, end: 900, minCount: here.length })
  }
  return { ...s, input: { ...s.input, peaks } }
}
