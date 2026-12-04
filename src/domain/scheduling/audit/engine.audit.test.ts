/**
 * Auditoria do motor 5x2 com oráculo independente.
 *  - cenários aleatórios (semente fixa): nenhuma regra obrigatória violada, saída completa e determinística;
 *  - solução plantada: existe escala com cobertura total, então o motor nunca pode dizer "inviável comprovado";
 *  - força bruta em casos pequenos: compara a melhor cobertura possível com a do motor.
 * Relatório opcional: defina AUDIT_REPORT=<arquivo>.
 */
import * as fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { generateSchedule } from '../engine'
import { makeRule, makeShift } from '../fixtures'
import type { Employee, GenerationInput } from '../types'
import { days, dow, oracleFloaterViolations, oracleMissing, oraclePeakMissing, oracleViolations, plusDays } from './oracle'
import { START, peaksFrom, plantedScenario, randomScenario, rng, withRandomPeaks } from './scenarios'

const report: string[] = []
const log = (s: string) => report.push(s)

function checkInvariants(input: GenerationInput, rule = input.rules[0]!) {
  const t0 = performance.now()
  const r = generateSchedule(input)
  const ms = performance.now() - t0
  const problems: string[] = []
  if (r.status === 'config_invalida') {
    if (r.entries.length) problems.push('config_invalida com entradas')
    return { r, ms, problems }
  }
  problems.push(...oracleViolations(input, r.entries, r.rangeStart, r.rangeEnd, rule))
  if (r.conflicts.length) problems.push(`motor reportou conflitos: ${r.conflicts.map((c) => c.code).join(',')}`)
  const missing = oracleMissing(input, r.entries, r.rangeStart, r.rangeEnd)
  const reported = r.deficits.reduce((s, d) => s + d.missing, 0)
  if (missing !== reported) problems.push(`déficit divergente: oráculo ${missing} x motor ${reported}`)
  const peakGap = oraclePeakMissing(input, r.entries, r.rangeStart, r.rangeEnd)
  const peakReported = r.peaks.reduce((s, c) => s + Math.max(0, c.required - c.assigned), 0)
  if (peakGap !== peakReported) problems.push(`falta de pico divergente: oráculo ${peakGap} x motor ${peakReported}`)
  if ((r.status === 'viavel') !== (missing + peakGap === 0)) problems.push(`status ${r.status} com déficit ${missing} e pico ${peakGap}`)
  if (r.status === 'inviavel_comprovado' && r.diagnostics.length === 0) problems.push('inviável sem prova')
  for (const [id, mins] of Object.entries(r.hoursByEmployee)) {
    const emp = input.employees.find((e) => e.id === id)
    if (emp && mins > Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes) * (r.entries.length ? (days(r.rangeStart, r.rangeEnd).length / 7) : 1)) problems.push(`${id} acima da jornada no total`)
  }
  return { r, ms, problems }
}

describe('auditoria do motor — cenários aleatórios', () => {
  const R = rng(20261128)
  const scenarios = Array.from({ length: 160 }, (_, i) => randomScenario(R, i))

  it('nenhuma regra obrigatória violada, saída completa, déficit e status coerentes', () => {
    const failures: string[] = []
    const stats: Record<string, number> = {}
    let worst = 0
    for (const s of scenarios) {
      const { r, ms, problems } = checkInvariants(s.input, s.rule)
      stats[r.status] = (stats[r.status] ?? 0) + 1
      worst = Math.max(worst, ms)
      if (problems.length) failures.push(`${s.label}: ${problems.slice(0, 3).join(' | ')}`)
    }
    log(`aleatórios: ${JSON.stringify(stats)} pior tempo ${worst.toFixed(0)} ms`)
    failures.forEach((f) => log('  FALHA ' + f))
    expect(failures).toEqual([])
  })

  it('determinístico: mesma entrada, mesma saída', () => {
    for (const s of scenarios.slice(0, 25)) {
      expect(generateSchedule(structuredClone(s.input))).toEqual(generateSchedule(structuredClone(s.input)))
    }
  })
})

describe('auditoria do motor — solução plantada (existe escala com cobertura total)', () => {
  it.each([[false, 777], [true, 9090]] as const)('nunca declara inviável; mede quantas vezes encontra a solução (difícil=%s)', (hard, seed) => {
    const R = rng(seed)
    let total = 0
    let found = 0
    const failures: string[] = []
    const misses: string[] = []
    for (let i = 0; i < 80; i++) {
      const s = plantedScenario(R, i, hard)
      if (!s) continue
      total++
      const { r, problems } = checkInvariants(s.input, s.rule)
      if (problems.length) failures.push(`${s.label}: ${problems.slice(0, 3).join(' | ')}`)
      if (r.status === 'inviavel_comprovado' || r.status === 'config_invalida') failures.push(`${s.label}: declarou ${r.status}`)
      if (r.status === 'viavel') found++
      else misses.push(`${s.label}: ${r.status}, faltam ${r.deficits.reduce((a, d) => a + d.missing, 0)}`)
    }
    log(`plantados${hard ? " (difíceis)" : ""}: ${found}/${total} resolvidos com cobertura total`)
    misses.forEach((m) => log('  não resolvido ' + m))
    failures.forEach((f) => log('  FALHA ' + f))
    expect(failures).toEqual([])
    expect(total).toBeGreaterThan(30)
    // meta de qualidade: resolver a grande maioria dos casos sabidamente viáveis
    expect(found / total).toBeGreaterThanOrEqual(0.9)
  })
})

describe('auditoria do motor — trabalho em outra loja (folguista)', () => {
  it('somando as lojas: nenhuma regra violada, nunca no mesmo dia, cobertura coerente', () => {
    const R = rng(7272)
    const failures: string[] = []
    let worst = 0
    for (let i = 0; i < 100; i++) {
      const s = randomScenario(R, i)
      const shifts = s.input.shifts
      const external = s.input.employees.filter(() => R.chance(0.4)).flatMap((e) =>
        days(s.input.periodStart, s.input.periodEnd).filter(() => R.chance(0.25)).map((date) => {
          const sh = R.pick(shifts)
          return { employeeId: e.id, date, kind: 'trabalho' as const, shiftId: 'outra', start: sh.start, end: sh.end, breakMinutes: sh.breakMinutes }
        }),
      )
      // o trabalho da outra loja precisa ser válido por si só (com todos de folga aqui); o contrário é dado de entrada ruim
      const allOff = s.input.employees.flatMap((e) => days(s.input.periodStart, s.input.periodEnd).map((date) => ({ employeeId: e.id, date, kind: 'folga' as const })))
      const bad = new Set(oracleViolations({ ...s.input, external }, allOff, s.input.periodStart, s.input.periodEnd, s.rule).map((v) => v.split(' ')[0]))
      const input = { ...s.input, external: external.filter((x) => !bad.has(x.employeeId)) }
      const { ms, problems } = checkInvariants(input, s.rule)
      worst = Math.max(worst, ms)
      if (problems.length) failures.push(`${s.label} ext=${input.external.length}: ${problems.slice(0, 3).join(' | ')}`)
    }
    log(`outra loja aleatórios: pior tempo ${worst.toFixed(0)} ms`)
    failures.forEach((f) => log('  FALHA ' + f))
    expect(failures).toEqual([])
  })
})

describe('auditoria do motor — folguista (dias fixos, loja coberta, origem reservada)', () => {
  it('regras do folguista e regras obrigatórias, somando o trabalho em outra loja', () => {
    const R = rng(9393)
    const failures: string[] = []
    let worst = 0
    for (let i = 0; i < 100; i++) {
      const s = randomScenario(R, i)
      const weeks = days(s.input.periodStart, s.input.periodEnd).filter((d) => dow(d) === 0)
      const floaters = new Set(s.input.employees.filter(() => R.chance(0.3)).map((e) => e.id))
      const employees: Employee[] = s.input.employees.map((e) => {
        if (!floaters.has(e.id)) return e
        const freeDays = R.shuffle([0, 1, 2, 3, 4, 5, 6].filter((d) => !e.fixedDaysOff.includes(d)))
        const nHere = R.int(0, 2)
        // pares extras: qualquer setor da loja com função base ou sênior (nunca o do cadastro)
        const pairs = ['peixaria', 'caixa'].flatMap((d) => ['base', 'senior'].map((j) => ({ departmentId: d, jobRoleId: j }))).filter((p) => !(p.departmentId === e.departmentId && p.jobRoleId === e.jobRoleId))
        return {
          ...e,
          roles: R.shuffle(pairs).slice(0, R.int(0, 2)),
          floater: {
            here: R.chance(0.5) ? ('origem' as const) : ('coberta' as const),
            fixedHere: freeDays.slice(0, nHere).sort(),
            fixedElsewhere: R.chance(0.4) ? freeDays.slice(nHere, nHere + 1) : [],
            completeWeeks: weeks.filter(() => R.chance(0.5)),
          },
        }
      })
      // trabalho em outra loja: só para folguistas, fora dos fixos daqui, e válido por si só
      const shifts = s.input.shifts
      const external = employees.filter((e) => e.floater).flatMap((e) =>
        days(s.input.periodStart, s.input.periodEnd)
          .filter((d) => !e.floater?.fixedHere.includes(dow(d)) && R.chance(0.3))
          .map((date) => {
            const sh = R.pick(shifts)
            return { employeeId: e.id, date, kind: 'trabalho' as const, shiftId: 'outra', start: sh.start, end: sh.end, breakMinutes: sh.breakMinutes }
          }),
      )
      const allOff = employees.flatMap((e) => days(s.input.periodStart, s.input.periodEnd).map((date) => ({ employeeId: e.id, date, kind: 'folga' as const })))
      const bad = new Set(oracleViolations({ ...s.input, employees, external }, allOff, s.input.periodStart, s.input.periodEnd, s.rule).map((v) => v.split(' ')[0]))
      const input = { ...s.input, employees, external: external.filter((x) => !bad.has(x.employeeId)) }
      const { r, ms, problems } = checkInvariants(input, s.rule)
      worst = Math.max(worst, ms)
      if (r.status !== 'config_invalida') problems.push(...oracleFloaterViolations(input, r.entries, r.warnings, r.rangeStart, r.rangeEnd))
      if (problems.length) failures.push(`${s.label} folguistas=${floaters.size} ext=${input.external.length}: ${problems.slice(0, 3).join(' | ')}`)
    }
    log(`folguista aleatórios: pior tempo ${worst.toFixed(0)} ms`)
    failures.forEach((f) => log('  FALHA ' + f))
    expect(failures).toEqual([])
  })
})

describe('auditoria do motor — horários de pico', () => {
  it('aleatórios: nenhuma regra violada, falta de pico e status coerentes', () => {
    const R = rng(5150)
    const failures: string[] = []
    let worst = 0
    for (let i = 0; i < 100; i++) {
      const s = withRandomPeaks(R, randomScenario(R, i))
      const { ms, problems } = checkInvariants(s.input, s.rule)
      worst = Math.max(worst, ms)
      if (problems.length) failures.push(`${s.label}: ${problems.slice(0, 3).join(' | ')}`)
    }
    log(`picos aleatórios: pior tempo ${worst.toFixed(0)} ms`)
    failures.forEach((f) => log('  FALHA ' + f))
    expect(failures).toEqual([])
  })

  it('plantados: nunca declara inviável o que tem solução; mede quantos resolve', () => {
    const R = rng(6161)
    const failures: string[] = []
    let total = 0
    let found = 0
    for (let i = 0; i < 60; i++) {
      const base = plantedScenario(R, i)
      if (!base) continue
      // a solução usada como referência é a do próprio motor, já conferida pelo oráculo
      const solved = generateSchedule(base.input)
      if (solved.status !== 'viavel') continue
      const s = peaksFrom(R, base, solved.entries)
      if (!s.input.peaks?.length) continue
      total++
      const { r, problems } = checkInvariants(s.input, s.rule)
      if (problems.length) failures.push(`${s.label}: ${problems.slice(0, 3).join(' | ')}`)
      if (r.status === 'inviavel_comprovado' || r.status === 'config_invalida') failures.push(`${s.label}: declarou ${r.status}`)
      if (r.status === 'viavel') found++
    }
    log(`picos plantados: ${found}/${total} resolvidos`)
    failures.forEach((f) => log('  FALHA ' + f))
    expect(failures).toEqual([])
    expect(total).toBeGreaterThan(20)
    expect(found / total).toBeGreaterThanOrEqual(0.85)
  })
})

describe('auditoria do motor — força bruta (1 semana, 1 turno, até 4 pessoas)', () => {
  it('a cobertura do motor é igual à ótima; "inviável" só quando o ótimo tem falta', () => {
    const R = rng(4242)
    const shift = makeShift('abertura', '07:00', '16:24')
    const rule = makeRule()
    const failures: string[] = []
    let optimal = 0
    let cases = 0
    for (let c = 0; c < 120; c++) {
      const n = R.int(2, 4)
      const employees: Employee[] = Array.from({ length: n }, (_, i) => ({
        id: `b${i}`, name: `B${i}`, departmentId: 'peixaria', jobRoleId: 'base',
        weeklyMinutes: R.pick([2640, 2640, 1600]), fixedDaysOff: R.chance(0.3) ? [R.int(0, 6)] : [],
        preferredDaysOff: [], allowedShiftIds: [], defaultShiftId: 'abertura', ruleId: null, active: true,
      }))
      const absences = employees.filter(() => R.chance(0.2)).map((e) => {
        const s = plusDays(START, R.int(0, 5))
        return { employeeId: e.id, kind: 'ferias' as const, startDate: s, endDate: plusDays(s, R.int(0, 2)) }
      })
      const need = [0, 1, 2, 3, 4, 5, 6].map(() => R.int(0, Math.min(3, n)))
      const input: GenerationInput = {
        employees, shifts: [shift], rules: [rule], absences, history: [],
        coverages: need.flatMap((m, wd) => (m > 0 ? [{ weekday: wd, departmentId: 'peixaria', jobRoleId: null, shiftId: 'abertura', minCount: m }] : [])),
        periodStart: START, periodEnd: plusDays(START, 6),
      }
      // ótimo por força bruta: cada pessoa escolhe qualquer subconjunto válido de dias
      const week = days(START, plusDays(START, 6))
      const options = employees.map((e) => {
        const avail = [0, 1, 2, 3, 4, 5, 6].filter((i) => !e.fixedDaysOff.includes(i) && !absences.some((a) => a.employeeId === e.id && a.startDate <= week[i]! && week[i]! <= a.endDate))
        const maxDays = Math.min(rule.workDays, Math.floor(Math.min(e.weeklyMinutes, rule.weeklyMaxMinutes) / shift.netMinutes))
        const subsets: number[] = []
        for (let m = 0; m < 128; m++) {
          let ok = true; let cnt = 0
          for (let i = 0; i < 7; i++) if (m & (1 << i)) { cnt++; if (!avail.includes(i)) ok = false }
          if (ok && cnt <= maxDays) subsets.push(m)
        }
        return subsets
      })
      let best = Infinity
      const rec = (i: number, counts: number[]) => {
        if (i === employees.length) {
          best = Math.min(best, need.reduce((s, m, wd) => s + Math.max(0, m - (counts[wd] ?? 0)), 0))
          return
        }
        for (const m of options[i]!) rec(i + 1, counts.map((c2, wd) => c2 + ((m >> wd) & 1)))
      }
      rec(0, [0, 0, 0, 0, 0, 0, 0])
      const { r, problems } = checkInvariants(input, rule)
      cases++
      const got = r.deficits.reduce((s, d) => s + d.missing, 0)
      if (problems.length) failures.push(`caso ${c}: ${problems.join(' | ')}`)
      if (r.status === 'inviavel_comprovado' && best === 0) failures.push(`caso ${c}: declarou inviável mas existe solução`)
      if (got === best) optimal++
      else failures.push(`caso ${c}: motor deixou ${got} faltas, ótimo ${best}`)
      void dow
    }
    log(`força bruta: ${optimal}/${cases} com cobertura ótima`)
    failures.forEach((f) => log('  FALHA ' + f))
    if (process.env.AUDIT_REPORT) fs.writeFileSync(process.env.AUDIT_REPORT, report.join('\n'))
    expect(failures).toEqual([])
  })
})
