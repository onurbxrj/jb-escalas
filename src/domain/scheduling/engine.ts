import {
  addDays,
  eachDay,
  expandToFullWeeks,
  isSunday,
  weekdayMon0,
} from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import {
  computeCoverage,
  selectRule,
  validateEmployee,
  validateSchedule,
} from '../validation/validateSchedule'
import type { DateRange } from '../validation/validateSchedule'
import type {
  Deficit,
  Employee,
  Entry,
  GenerationInput,
  GenerationResult,
  ScheduleContext,
  Shift,
  Warning,
  WorkRule,
} from './types'

const DEFAULT_MAX_ITERATIONS = 1_500

const SCORE_DEFICIT = 10_000
const SCORE_SUNDAY = 300
const SCORE_SUNDAY_CONSECUTIVE = 2_500
const SCORE_PREFERENCE = 30
const SCORE_IDLE_DAY = 5

const byNameId = (a: Employee, b: Employee) =>
  a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id)

const fmt = (d: DateStr) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

function combinations(items: number[], k: number): number[][] {
  if (k === 0) return [[]]
  const out: number[][] = []
  const rec = (start: number, acc: number[]) => {
    if (acc.length === k) {
      out.push([...acc])
      return
    }
    for (let i = start; i < items.length; i++) {
      acc.push(items[i] as number)
      rec(i + 1, acc)
      acc.pop()
    }
  }
  rec(0, [])
  return out
}

function usableShifts(emp: Employee, shifts: Shift[], rule: WorkRule): Shift[] {
  return shifts
    .filter((s) => emp.allowedShiftIds.length === 0 || emp.allowedShiftIds.includes(s.id))
    .filter((s) => s.netMinutes <= rule.dailyMaxMinutes && s.breakMinutes >= rule.minBreakMinutes)
}

function workEntry(emp: Employee, date: DateStr, s: Shift): Entry {
  return {
    employeeId: emp.id,
    date,
    kind: 'trabalho',
    shiftId: s.id,
    start: s.start,
    end: s.end,
    breakMinutes: s.breakMinutes,
  }
}

interface Config {
  errors: string[]
  warnings: Warning[]
}

function checkConfig(input: GenerationInput, ctx: ScheduleContext, rangeStart: DateStr): Config {
  const errors: string[] = []
  const warnings: Warning[] = []
  if (input.periodStart > input.periodEnd) errors.push('A data inicial é depois da data final.')
  if (ctx.employees.length === 0) errors.push('Não há funcionários ativos nesta loja para gerar a escala.')
  const shiftIds = new Set(ctx.shifts.map((s) => s.id))
  for (const c of ctx.coverages) {
    if (!shiftIds.has(c.shiftId)) errors.push('Há cobertura mínima configurada para um turno inativo ou inexistente nesta loja. Reative o turno ou ajuste a cobertura.')
  }
  const rangeEnd = expandToFullWeeks(input.periodStart, input.periodEnd).end
  for (const emp of ctx.employees) {
    // a regra precisa existir em TODAS as semanas do intervalo (a vigência pode terminar no meio)
    let missingWeek: DateStr | null = null
    for (let ws = rangeStart; ws <= rangeEnd && !missingWeek; ws = addDays(ws, 7)) {
      if (!selectRule(ctx.rules, ws, emp.ruleId)) missingWeek = ws
    }
    const rule = selectRule(ctx.rules, rangeStart, emp.ruleId)
    if (missingWeek || !rule) {
      errors.push(`Não há regra trabalhista vigente na semana de ${fmt(missingWeek ?? rangeStart)} para ${emp.name}.`)
      continue
    }
    const shifts = usableShifts(emp, ctx.shifts, rule)
    if (shifts.length === 0) {
      errors.push(`${emp.name} não possui turno compatível (permitido, dentro do limite diário e do intervalo mínimo).`)
      continue
    }
    const minNet = Math.min(...shifts.map((s) => s.netMinutes))
    const cap = Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes)
    if (minNet * rule.workDays > cap) {
      warnings.push({
        code: 'JORNADA_INCOMPATIVEL',
        employeeId: emp.id,
        message: `A carga horária de ${emp.name} é incompatível com 5 dias nos turnos cadastrados; ele(a) será escalado(a) em menos dias para não gerar hora extra.`,
      })
    }
  }
  return { errors: [...new Set(errors)], warnings }
}

/** Provas de inviabilidade: só afirma quando a conta agregada garante que não existe solução. */
function proveInfeasible(ctx: ScheduleContext, range: DateRange): string[] {
  const messages: string[] = []
  const absentOn = (e: Employee, d: DateStr) =>
    ctx.absences.some((a) => a.employeeId === e.id && a.startDate <= d && d <= a.endDate)
  const availOn = (e: Employee, d: DateStr) =>
    e.active && !absentOn(e, d) && !e.fixedDaysOff.includes(weekdayMon0(d))
  const shiftName = (id: string) => ctx.shifts.find((s) => s.id === id)?.name ?? id

  for (const date of eachDay(range.rangeStart, range.rangeEnd)) {
    const wd = weekdayMon0(date)
    const rows = ctx.coverages.filter((c) => c.weekday === wd && c.minCount > 0)
    const perDept = new Map<string, number>()
    for (const row of rows) {
      const eligible = ctx.employees.filter(
        (e) =>
          availOn(e, date) &&
          e.departmentId === row.departmentId &&
          (row.jobRoleId === null || e.jobRoleId === row.jobRoleId) &&
          (e.allowedShiftIds.length === 0 || e.allowedShiftIds.includes(row.shiftId)),
      ).length
      if (eligible < row.minCount) {
        messages.push(
          `Faltam funcionários elegíveis para o turno ${shiftName(row.shiftId)} em ${fmt(date)}: necessário ${row.minCount}, elegíveis ${eligible}.`,
        )
      }
      perDept.set(row.departmentId, (perDept.get(row.departmentId) ?? 0) + row.minCount)
    }
    for (const [dept, need] of perDept) {
      const avail = ctx.employees.filter((e) => e.departmentId === dept && availOn(e, date)).length
      if (avail < need) {
        messages.push(`Faltam funcionários no setor em ${fmt(date)}: necessário ${need}, disponíveis ${avail}.`)
      }
    }
  }
  for (let ws = range.rangeStart; ws <= range.rangeEnd; ws = addDays(ws, 7)) {
    const days = eachDay(ws, addDays(ws, 6))
    const depts = new Set(ctx.coverages.map((c) => c.departmentId))
    for (const dept of depts) {
      const need = ctx.coverages
        .filter((c) => c.departmentId === dept)
        .reduce((s, c) => s + c.minCount, 0)
      const cap = ctx.employees
        .filter((e) => e.departmentId === dept)
        .reduce((s, e) => {
          const rule = selectRule(ctx.rules, ws, e.ruleId)
          const availDays = days.filter((d) => availOn(e, d)).length
          return s + Math.min(rule?.workDays ?? 5, availDays)
        }, 0)
      if (need > cap) {
        messages.push(
          `A quantidade de funcionários é insuficiente na semana de ${fmt(ws)}: necessidade de ${need} pessoa-dias contra capacidade de ${cap}.`,
        )
      }
    }
  }
  return [...new Set(messages)]
}

export function generateSchedule(input: GenerationInput): GenerationResult {
  const { start: rangeStart, end: rangeEnd } = expandToFullWeeks(input.periodStart, input.periodEnd)
  const range: DateRange = { rangeStart, rangeEnd }
  const maxIterations = input.maxIterations ?? DEFAULT_MAX_ITERATIONS

  const employees = input.employees.filter((e) => e.active).sort(byNameId)
  const ctx: ScheduleContext = {
    employees,
    shifts: input.shifts,
    rules: input.rules,
    absences: input.absences,
    coverages: input.coverages,
    history: input.history,
  }

  const config = checkConfig(input, ctx, rangeStart)
  if (config.errors.length > 0) {
    return {
      status: 'config_invalida',
      rangeStart,
      rangeEnd,
      entries: [],
      conflicts: [],
      deficits: [],
      warnings: config.warnings,
      diagnostics: config.errors,
      iterations: 0,
      hoursByEmployee: {},
    }
  }

  const generated: Entry[] = []
  let iterations = 0
  let limitHit = false

  const absenceKind = (emp: Employee, d: DateStr) =>
    ctx.absences.find((a) => a.employeeId === emp.id && a.startDate <= d && d <= a.endDate)?.kind

  for (let ws = rangeStart; ws <= rangeEnd; ws = addDays(ws, 7)) {
    const weekDays = eachDay(ws, addDays(ws, 6))
    const weekRange: DateRange = { rangeStart: ws, rangeEnd: addDays(ws, 6) }
    const weekCtx: ScheduleContext = { ...ctx, history: [...ctx.history, ...generated] }
    const allWork = [...weekCtx.history]

    const sundaysWorked = new Map<string, number>()
    for (const e of allWork) {
      if (e.kind === 'trabalho' && isSunday(e.date)) {
        sundaysWorked.set(e.employeeId, (sundaysWorked.get(e.employeeId) ?? 0) + 1)
      }
    }

    const workedPrevSunday = new Set(
      allWork.filter((e) => e.kind === 'trabalho' && e.date === addDays(ws, -1)).map((e) => e.employeeId),
    )

    const lastEntryBefore = (empId: string): Entry | undefined =>
      allWork.find((e) => e.employeeId === empId && e.date === addDays(ws, -1))

    const missingOf = (deficits: Deficit[], date: DateStr, emp: Employee, shiftId: string) =>
      deficits
        .filter(
          (d) =>
            d.date === date &&
            d.shiftId === shiftId &&
            d.departmentId === emp.departmentId &&
            (d.jobRoleId === null || d.jobRoleId === emp.jobRoleId),
        )
        .reduce((s, d) => s + d.missing, 0)

    /** Monta a semana do funcionário para um padrão de dias trabalhados. */
    const buildWeek = (emp: Employee, pattern: number[], others: Entry[]): Entry[] | null => {
      const rule = selectRule(ctx.rules, ws, emp.ruleId) as WorkRule
      const shifts = usableShifts(emp, ctx.shifts, rule)
      const { deficits } = computeCoverage(weekCtx, others, weekRange)
      const cap = Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes)
      const out: Entry[] = []
      let minutes = 0
      let prev = lastEntryBefore(emp.id)
      for (let i = 0; i < 7; i++) {
        const date = weekDays[i] as DateStr
        const abs = absenceKind(emp, date)
        if (pattern.includes(i)) {
          const prevEnd =
            prev && prev.kind === 'trabalho' && prev.end !== undefined ? prev.end : undefined
          const options = shifts
            .filter((s) => minutes + s.netMinutes <= cap)
            .filter((s) => prevEnd === undefined || s.start + 1440 - prevEnd >= rule.minRestBetweenShiftsMinutes)
            .sort(
              (a, b) =>
                missingOf(deficits, date, emp, b.id) - missingOf(deficits, date, emp, a.id) ||
                Number(b.id === emp.defaultShiftId) - Number(a.id === emp.defaultShiftId) ||
                a.start - b.start ||
                a.id.localeCompare(b.id),
            )
          const chosen = options[0]
          if (!chosen) return null
          minutes += chosen.netMinutes
          prev = workEntry(emp, date, chosen)
          out.push(prev)
        } else {
          prev = { employeeId: emp.id, date, kind: abs ?? 'folga' }
          out.push(prev)
        }
      }
      return out
    }

    const patternsFor = (emp: Employee): number[][] => {
      const rule = selectRule(ctx.rules, ws, emp.ruleId) as WorkRule
      const avail = weekDays
        .map((d, i) => ({ d, i }))
        .filter(({ d, i }) => !absenceKind(emp, d) && !emp.fixedDaysOff.includes(i))
        .map(({ i }) => i)
      const out: number[][] = []
      for (let k = Math.min(rule.workDays, avail.length); k >= 0; k--) out.push(...combinations(avail, k))
      return out
    }

    const score = (emp: Employee, pattern: number[], entries: Entry[], others: Entry[]): number => {
      const { deficits } = computeCoverage(weekCtx, [...others, ...entries], weekRange)
      const missing = deficits.reduce((s, d) => s + d.missing, 0)
      let s = -missing * SCORE_DEFICIT
      if (pattern.includes(6)) {
        s -= SCORE_SUNDAY * (sundaysWorked.get(emp.id) ?? 0)
        if (workedPrevSunday.has(emp.id)) s -= SCORE_SUNDAY_CONSECUTIVE
      }
      for (const p of emp.preferredDaysOff) if (pattern.includes(p)) s -= SCORE_PREFERENCE
      for (const i of pattern) {
        const wd = i
        if (!ctx.coverages.some((c) => c.weekday === wd && c.minCount > 0)) s -= SCORE_IDLE_DAY
      }
      return s
    }

    /** Melhor padrão válido para o funcionário, dado o que os outros já têm. */
    const best = (emp: Employee, others: Entry[]): { entries: Entry[]; score: number } => {
      let bestK = -1
      let result: { entries: Entry[]; score: number; key: string } | null = null
      for (const pattern of patternsFor(emp)) {
        if (pattern.length < bestK) break
        const entries = buildWeek(emp, pattern, others)
        if (!entries) continue
        if (validateEmployee(weekCtx, emp, entries, weekRange).length > 0) continue
        const sc = score(emp, pattern, entries, others)
        const key = pattern.join('')
        if (
          !result ||
          pattern.length > bestK ||
          sc > result.score ||
          (sc === result.score && key < result.key)
        ) {
          if (pattern.length > bestK) bestK = pattern.length
          result = { entries, score: sc, key }
        }
      }
      if (result) return { entries: result.entries, score: result.score }
      const fallback = weekDays.map(
        (d): Entry => ({ employeeId: emp.id, date: d, kind: absenceKind(emp, d) ?? 'folga' }),
      )
      return { entries: fallback, score: score(emp, [], fallback, others) }
    }

    // Ordem determinística: menos opções primeiro; depois quem já trabalhou mais domingos
    // (escolhe antes e evita o domingo, garantindo o rodízio); depois nome e id.
    const order = [...employees].sort(
      (a, b) =>
        patternsFor(a).length - patternsFor(b).length ||
        Number(workedPrevSunday.has(b.id)) - Number(workedPrevSunday.has(a.id)) ||
        (sundaysWorked.get(b.id) ?? 0) - (sundaysWorked.get(a.id) ?? 0) ||
        byNameId(a, b),
    )
    const current = new Map<string, { entries: Entry[]; score: number }>()
    const othersOf = (id: string) =>
      [...current.entries()].filter(([k]) => k !== id).flatMap(([, v]) => v.entries)

    for (const emp of order) current.set(emp.id, best(emp, othersOf(emp.id)))

    // Busca local limitada: reotimiza cada funcionário contra os demais até convergir.
    let converged = false
    while (!converged) {
      converged = true
      for (const emp of order) {
        if (iterations >= maxIterations) {
          limitHit = true
          converged = true
          break
        }
        iterations++
        const others = othersOf(emp.id)
        const cur = current.get(emp.id)
        if (!cur) continue
        const curScore = score(
          emp,
          cur.entries.filter((e) => e.kind === 'trabalho').map((e) => weekdayMon0(e.date)),
          cur.entries,
          others,
        )
        const cand = best(emp, others)
        if (cand.score > curScore) {
          current.set(emp.id, cand)
          converged = false
        }
      }
      if (limitHit) break
    }

    // Fase 2 (só se ainda há déficit): movimentos em pares. Remove dois funcionários, refaz um e depois o outro
    // (nas duas ordens) e aceita apenas se a pontuação conjunta melhora. Continua determinístico e limitado.
    const patternOf = (entries: Entry[]) => entries.filter((e) => e.kind === 'trabalho').map((e) => weekdayMon0(e.date))
    const allEntries = () => [...current.values()].flatMap((v) => v.entries)
    const missingNow = () =>
      computeCoverage(weekCtx, allEntries(), weekRange).deficits.reduce((sum, d) => sum + d.missing, 0)
    let pairImproved = !limitHit && missingNow() > 0
    while (pairImproved && !limitHit) {
      pairImproved = false
      pairs: for (let i = 0; i < order.length; i++) {
        for (let j = i + 1; j < order.length; j++) {
          if (iterations >= maxIterations) {
            limitHit = true
            break pairs
          }
          iterations++
          const a = order[i] as Employee
          const b = order[j] as Employee
          const ca = current.get(a.id)
          const cb = current.get(b.id)
          if (!ca || !cb) continue
          const rest = [...current.entries()]
            .filter(([k]) => k !== a.id && k !== b.id)
            .flatMap(([, v]) => v.entries)
          const pairScore = (x: Employee, ex: Entry[], y: Employee, ey: Entry[]) =>
            score(x, patternOf(ex), ex, [...rest, ...ey]) + score(y, patternOf(ey), ey, [...rest, ...ex])
          let bestSum = pairScore(a, ca.entries, b, cb.entries)
          let bestPair: { x: Employee; ex: Entry[]; y: Employee; ey: Entry[] } | null = null
          for (const [x, y] of [[a, b], [b, a]] as [Employee, Employee][]) {
            const bx = best(x, rest)
            const by = best(y, [...rest, ...bx.entries])
            const sum = pairScore(x, bx.entries, y, by.entries)
            if (sum > bestSum) {
              bestSum = sum
              bestPair = { x, ex: bx.entries, y, ey: by.entries }
            }
          }
          if (bestPair) {
            current.set(bestPair.x.id, { entries: bestPair.ex, score: 0 })
            current.set(bestPair.y.id, { entries: bestPair.ey, score: 0 })
            pairImproved = true
            if (missingNow() === 0) break pairs
          }
        }
      }
      if (missingNow() === 0) break
    }

    for (const emp of order) generated.push(...(current.get(emp.id)?.entries ?? []))
  }

  const validation = validateSchedule(ctx, generated, range)
  const warnings = [...config.warnings, ...validation.warnings]
  const diagnostics: string[] = []
  const proof = proveInfeasible(ctx, range)

  let status: GenerationResult['status']
  if (validation.conflicts.length > 0) {
    status = 'nao_encontrada_no_limite'
    diagnostics.push('A busca não encontrou uma escala sem violações obrigatórias.')
  } else if (validation.deficits.length === 0) {
    status = 'viavel'
  } else if (proof.length > 0) {
    status = 'inviavel_comprovado'
    diagnostics.push(...proof)
  } else if (limitHit) {
    status = 'nao_encontrada_no_limite'
    diagnostics.push(
      'A busca atingiu o limite de execução antes de encontrar uma escala que cubra todas as necessidades. Isso não prova que a solução não exista.',
    )
  } else {
    status = 'deficit_operacional'
    diagnostics.push('Foi gerada uma escala válida, mas parte da cobertura mínima não foi atendida.')
  }

  return {
    status,
    rangeStart,
    rangeEnd,
    entries: generated,
    conflicts: validation.conflicts,
    deficits: validation.deficits,
    warnings,
    diagnostics,
    iterations,
    hoursByEmployee: validation.hoursByEmployee,
  }
}
