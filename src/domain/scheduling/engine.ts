import { addDays, eachDay, expandToFullWeeks, isSunday, weekdayMon0, dm } from '../calculations/dates'
import { formatHHMM } from '../calculations/time'
import type { DateStr } from '../calculations/dates'
import {
  computeCoverage,
  fitsStoreHours,
  selectRule,
  validateEmployee,
  validateSchedule,
} from '../validation/validateSchedule'
import type { DateRange } from '../validation/validateSchedule'
import { computePeaks, coversPeak, peakMissing, peaksOn } from '../validation/peaks'
import { closedDayWarnings, openDaysOnly } from '../validation/closedDays'
import { canFill, postFits, postsOf, withPost } from './posts'
import type {
  Deficit,
  Employee,
  Entry,
  GenerationInput,
  GenerationResult,
  Peak,
  Post,
  PeakCell,
  ScheduleContext,
  Shift,
  Warning,
  WorkRule,
} from './types'

const DEFAULT_MAX_ITERATIONS = 1_500
/** Tetos de passadas por semana: impedem que a busca gaste tempo em ganhos só de preferência. */
const MAX_SINGLE_PASSES = 4
const MAX_PAIR_PASSES = 2
/** Tentativas por setor e semana no acabamento dos domingos. */
const MAX_SUNDAY_TRIES = 40

const SCORE_DEFICIT = 10_000
const SCORE_SUNDAY = 300
const SCORE_SUNDAY_CONSECUTIVE = 2_500
const SCORE_PREFERENCE = 30
const SCORE_IDLE_DAY = 5
/** Folguista numa loja coberta: cada dia livre trabalhado sem reduzir falta (mais que preferência e domingos, menos que falta). */
const SCORE_FLOATER_IDLE = 5_000

const byNameId = (a: Employee, b: Employee) =>
  a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id)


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
      errors.push(`Não há regra trabalhista vigente na semana de ${dm(missingWeek ?? rangeStart)} para ${emp.name}.`)
      continue
    }
    const shifts = usableShifts(emp, ctx.shifts, rule)
    for (const s of ctx.shifts) {
      if (emp.allowedShiftIds.length > 0 && !emp.allowedShiftIds.includes(s.id)) continue
      const reason =
        s.breakMinutes < rule.minBreakMinutes
          ? `o intervalo de ${s.breakMinutes} min é menor que o mínimo de ${rule.minBreakMinutes} min`
          : s.netMinutes > rule.dailyMaxMinutes
            ? `a jornada de ${s.netMinutes} min passa do máximo diário de ${rule.dailyMaxMinutes} min`
            : null
      const message = `O turno ${s.name} não foi usado: ${reason} da regra "${rule.name}".`
      if (reason && !warnings.some((w) => w.message === message)) warnings.push({ code: 'TURNO_DESCARTADO', message })
    }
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

/** além do fechamento, só se a própria cobertura pedir o turno nesse dia (a validação avisa) */
const shiftFitsDay = (ctx: ScheduleContext, weekday: number, s: Shift) =>
  fitsStoreHours(ctx, weekday, s.end) || ctx.coverages.some((c) => c.weekday === weekday && c.shiftId === s.id && c.minCount > 0)

/** Existe turno utilizável pela pessoa, nesse dia, que cubra a janela do pico? */
function canCoverPeak(ctx: ScheduleContext, emp: Employee, date: DateStr, p: Peak): boolean {
  const rule = selectRule(ctx.rules, date, emp.ruleId)
  return !!rule && usableShifts(emp, ctx.shifts, rule).some((s) => coversPeak(s.start, s.end, p) && shiftFitsDay(ctx, weekdayMon0(date), s))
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
          canFill(e, row.departmentId, row.jobRoleId) &&
          (e.allowedShiftIds.length === 0 || e.allowedShiftIds.includes(row.shiftId)),
      ).length
      if (eligible < row.minCount) {
        messages.push(
          `Faltam funcionários elegíveis para o turno ${shiftName(row.shiftId)} em ${dm(date)}: necessário ${row.minCount}, elegíveis ${eligible}.`,
        )
      }
      perDept.set(row.departmentId, (perDept.get(row.departmentId) ?? 0) + row.minCount)
    }
    for (const [dept, need] of perDept) {
      const avail = ctx.employees.filter((e) => canFill(e, dept, null) && availOn(e, date)).length
      if (avail < need) {
        messages.push(`Faltam funcionários no setor em ${dm(date)}: necessário ${need}, disponíveis ${avail}.`)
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
        .filter((e) => canFill(e, dept, null))
        .reduce((s, e) => {
          const rule = selectRule(ctx.rules, ws, e.ruleId)
          const availDays = days.filter((d) => availOn(e, d)).length
          return s + Math.min(rule?.workDays ?? 5, availDays)
        }, 0)
      if (need > cap) {
        messages.push(
          `A quantidade de funcionários é insuficiente na semana de ${dm(ws)}: necessidade de ${need} pessoa-dias contra capacidade de ${cap}.`,
        )
      }
    }
  }
  // pico: quem está disponível no dia e tem algum turno que cubra a janela inteira
  for (const date of eachDay(range.rangeStart, range.rangeEnd)) {
    for (const p of peaksOn(ctx.peaks, date)) {
      const able = ctx.employees.filter((e) => canFill(e, p.departmentId, null) && availOn(e, date) && canCoverPeak(ctx, e, date, p)).length
      if (able < p.minCount) {
        messages.push(`Faltam funcionários no pico de ${dm(date)} (${formatHHMM(p.start)}–${formatHHMM(p.end)}): necessário ${p.minCount}, disponíveis ${able}.`)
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
  // cobertura e pico de dia em que a loja fecha não valem (aviso abaixo)
  const ctx: ScheduleContext = openDaysOnly({
    employees,
    shifts: input.shifts,
    rules: input.rules,
    absences: input.absences,
    coverages: input.coverages,
    history: input.history,
    storeHours: input.storeHours,
    peaks: input.peaks,
    external: input.external,
  })

  const config = checkConfig(input, ctx, rangeStart)
  config.warnings.unshift(...closedDayWarnings({ ...ctx, coverages: input.coverages, peaks: input.peaks }))
  if (config.errors.length > 0) {
    return {
      status: 'config_invalida',
      rangeStart,
      rangeEnd,
      entries: [],
      conflicts: [],
      deficits: [],
      peaks: [],
      warnings: config.warnings,
      diagnostics: config.errors,
      iterations: 0,
      hoursByEmployee: {},
    }
  }

  const generated: Entry[] = []
  let iterations = 0
  let limitHit = false
  /** a busca parou por teto de passadas com déficit acima do limite inferior comprovado */
  let searchCapped = false

  const shiftFits = (weekday: number, s: Shift) => shiftFitsDay(ctx, weekday, s)

  const absenceOf = (emp: Employee, d: DateStr) => ctx.absences.find((a) => a.employeeId === emp.id && a.startDate <= d && d <= a.endDate)
  const absenceKind = (emp: Employee, d: DateStr) => absenceOf(emp, d)?.kind
  /** dia sem trabalho: ausência (com a observação, ex.: a loja) ou folga */
  /** trabalho do funcionário em outra loja, por data */
  const external = new Map((input.external ?? []).filter((e) => e.kind === 'trabalho').map((e) => [`${e.employeeId}|${e.date}`, e]))
  const externalOn = (emp: Employee, d: DateStr) => external.get(`${emp.id}|${d}`)
  const offEntry = (emp: Employee, date: DateStr): Entry => {
    const a = absenceOf(emp, date)
    return a ? { employeeId: emp.id, date, kind: a.kind, ...(a.note && { note: a.note }) } : { employeeId: emp.id, date, kind: 'folga' }
  }

  const floaterWarnings: Warning[] = []
  for (let ws = rangeStart; ws <= rangeEnd; ws = addDays(ws, 7)) {
    const weekDays = eachDay(ws, addDays(ws, 6))
    const weekRange: DateRange = { rangeStart: ws, rangeEnd: addDays(ws, 6) }
    const weekCtx: ScheduleContext = { ...ctx, history: [...ctx.history, ...generated] }
    // o que já aconteceu antes desta semana, nesta e nas outras lojas
    const allWork = [...weekCtx.history, ...(ctx.external ?? []).filter((e) => e.date < ws)]

    const sundaysWorked = new Map<string, number>()
    for (const e of allWork) {
      if (e.kind === 'trabalho' && isSunday(e.date)) {
        sundaysWorked.set(e.employeeId, (sundaysWorked.get(e.employeeId) ?? 0) + 1)
      }
    }

    /** pessoas que faltam: postos da cobertura + horários de pico */
    const missingIn = (list: Entry[], range: DateRange) =>
      computeCoverage(weekCtx, list, range).deficits.reduce((sum, d) => sum + d.missing, 0) + peakMissing(computePeaks(weekCtx, list, range))
    const openPeaks = (list: Entry[]): PeakCell[] => computePeaks(weekCtx, list, weekRange).filter((c) => c.assigned < c.required)

    const workedPrevSunday = new Set(
      allWork.filter((e) => e.kind === 'trabalho' && e.date === addDays(ws, -1)).map((e) => e.employeeId),
    )

    // véspera da semana (último dia do histórico/semana anterior), indexada uma vez por semana
    const eve = addDays(ws, -1)
    const eveEntry = new Map(allWork.filter((e) => e.date === eve).map((e) => [e.employeeId, e]))
    const lastEntryBefore = (empId: string): Entry | undefined => eveEntry.get(empId)

    // Esta semana não pode fechar, com o trabalho já lançado em outra loja nas semanas seguintes, uma sequência
    // proibida (domingos, dias seguidos, descanso na virada). Compara com a semana toda de folga: só conta o que piora.
    const aheadCache = new Map<string, { range: DateRange; base: Set<string> } | null>()
    const vkey = (v: { code: string; date?: DateStr }) => `${v.code}|${v.date ?? ''}`
    const ahead = (emp: Employee) => {
      const hit = aheadCache.get(emp.id)
      if (hit !== undefined) return hit
      const rule = selectRule(ctx.rules, ws, emp.ruleId) as WorkRule
      const weeks = Math.max(1, rule.sundayOffEveryWeeks - 1, Math.ceil(rule.maxConsecutiveDays / 7))
      const range: DateRange = { rangeStart: addDays(ws, 7), rangeEnd: addDays(ws, 6 + 7 * weeks) }
      const any = eachDay(range.rangeStart, range.rangeEnd).some((d) => externalOn(emp, d))
      const r = any
        ? { range, base: new Set(validateEmployee(weekCtx, emp, weekDays.map((d) => offEntry(emp, d)), range).map(vkey)) }
        : null
      aheadCache.set(emp.id, r)
      return r
    }
    const validWeek = (emp: Employee, entries: Entry[]): boolean => {
      if (validateEmployee(weekCtx, emp, entries, weekRange).length > 0) return false
      const a = ahead(emp)
      return !a || validateEmployee(weekCtx, emp, entries, a.range).every((v) => a.base.has(vkey(v)))
    }

    /** Monta a semana do funcionário para um padrão de dias trabalhados. */
    /** falta por dia → (posto, turno) que este funcionário pode suprir, chave `${índice do posto}|${turno}` (uma vez por best()) */
    const needIndex = (emp: Employee, deficits: Deficit[]) => {
      const posts = postsOf(emp)
      const idx = new Map<DateStr, Map<string, number>>()
      for (const d of deficits) {
        posts.forEach((p, k) => {
          if (!postFits(p, d.departmentId, d.jobRoleId)) return
          let byShift = idx.get(d.date)
          if (!byShift) idx.set(d.date, (byShift = new Map()))
          const key = `${k}|${d.shiftId}`
          byShift.set(key, (byShift.get(key) ?? 0) + d.missing)
        })
      }
      return idx
    }

    const buildWeek = (emp: Employee, pattern: number[], need: Map<DateStr, Map<string, number>>, peaks: PeakCell[]): Entry[] | null => {
      const rule = selectRule(ctx.rules, ws, emp.ruleId) as WorkRule
      const shifts = usableShifts(emp, ctx.shifts, rule)
      const posts = postsOf(emp)
      const cap = Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes)
      const out: Entry[] = []
      // horas já feitas em outra loja nesta semana
      let minutes = weekDays.reduce((sum, d) => {
        const x = externalOn(emp, d)
        return x?.start !== undefined && x.end !== undefined ? sum + x.end - x.start - (x.breakMinutes ?? 0) : sum
      }, 0)
      let prev = lastEntryBefore(emp.id)
      for (let i = 0; i < 7; i++) {
        const date = weekDays[i] as DateStr
        
        if (pattern.includes(i)) {
          const prevEnd =
            prev && prev.kind === 'trabalho' && prev.end !== undefined ? prev.end : undefined
          const needToday = need.get(date)
          // um único posto por dia: escolhe o par (setor + função) e o turno de maior falta; desempate no par do cadastro
          const needAt = (k: number, shiftId: string) => needToday?.get(`${k}|${shiftId}`) ?? 0
          const peaksToday = peaks.filter((c) => c.date === date)
          const peaksMet = (k: number, s: Shift) => peaksToday.filter((c) => c.departmentId === posts[k]?.departmentId && coversPeak(s.start, s.end, c)).length
          const fitting = shifts
            .filter((s) => minutes + s.netMinutes <= cap)
            .filter((s) => shiftFits(i, s))
            .filter((s) => prevEnd === undefined || s.start + 1440 - prevEnd >= rule.minRestBetweenShiftsMinutes)
            // descanso até a jornada do dia seguinte em outra loja
            .filter((s) => {
              const next = externalOn(emp, addDays(date, 1))
              return next?.start === undefined || next.start + 1440 - s.end >= rule.minRestBetweenShiftsMinutes
            })
          const options = (posts.length === 1 ? fitting.map((s) => ({ s, k: 0 })) : fitting.flatMap((s) => posts.map((_, k) => ({ s, k })))).sort(
            (a, b) =>
              needAt(b.k, b.s.id) - needAt(a.k, a.s.id) ||
              peaksMet(b.k, b.s) - peaksMet(a.k, a.s) ||
              a.k - b.k ||
              Number(b.s.id === emp.defaultShiftId) - Number(a.s.id === emp.defaultShiftId) ||
              a.s.start - b.s.start ||
              a.s.id.localeCompare(b.s.id),
          )
          const chosen = options[0]
          if (!chosen) return null
          minutes += chosen.s.netMinutes
          prev = withPost(emp, workEntry(emp, date, chosen.s), posts[chosen.k] as Post)
          out.push(prev)
        } else {
          const off = offEntry(emp, date)
          out.push(off)
          // num dia em outra loja, o descanso do dia seguinte conta a partir daquela jornada
          prev = externalOn(emp, date) ?? off
        }
      }
      return out
    }

    /** 'coberta': só onde falta gente; 'reservado': origem antes das lojas cobertas terem escala; 'normal': regra de sempre. */
    const floaterMode = (emp: Employee): 'normal' | 'coberta' | 'reservado' => {
      const f = emp.floater
      if (!f) return 'normal'
      if (f.here === 'coberta') return 'coberta'
      return f.completeWeeks.includes(ws) ? 'normal' : 'reservado'
    }
    /** dias fixos nesta loja que o padrão deixou de fora (0 = cumpre todos) */
    const fixedMissing = (emp: Employee, pattern: number[]) =>
      (emp.floater?.fixedHere ?? []).filter((i) => !pattern.includes(i) && !absenceKind(emp, weekDays[i] as DateStr) && !externalOn(emp, weekDays[i] as DateStr)).length

    const patternCache = new Map<string, number[][]>()
    const patternsFor = (emp: Employee): number[][] => {
      const cached = patternCache.get(emp.id)
      if (cached) return cached
      const rule = selectRule(ctx.rules, ws, emp.ruleId) as WorkRule
      const avail = weekDays
        .map((d, i) => ({ d, i }))
        .filter(({ d, i }) => !absenceKind(emp, d) && !emp.fixedDaysOff.includes(i) && !externalOn(emp, d) && !emp.floater?.fixedElsewhere.includes(i))
        .map(({ i }) => i)
      // dias já trabalhados em outra loja saem do limite da semana
      const elsewhere = weekDays.filter((d) => externalOn(emp, d)).length
      // origem sem a semana liberada: só os dias fixos (os livres ficam reservados para as lojas cobertas)
      const days = floaterMode(emp) === 'reservado' ? avail.filter((i) => emp.floater?.fixedHere.includes(i)) : avail
      const out: number[][] = []
      for (let k = Math.min(Math.max(0, rule.workDays - elsewhere), days.length); k >= 0; k--) out.push(...combinations(days, k))
      patternCache.set(emp.id, out)
      return out
    }

    const sunday = weekDays[6] as DateStr
    const sundayNeeded = (emp: Employee, deficits: Deficit[], peaks: PeakCell[]) =>
      peaks.some((c) => c.date === sunday && canFill(emp, c.departmentId, null)) ||
      deficits.some((d) => d.date === sunday && canFill(emp, d.departmentId, d.jobRoleId))

    /** Vez no domingo: quem trabalhou menos domingos que os colegas do setor, ou não trabalhou o anterior, tem preferência. */
    const sundayTurn = new Map(
      employees.map((emp) => {
        const peers = employees.filter((e) => e.departmentId === emp.departmentId)
        const most = Math.max(...peers.map((e) => sundaysWorked.get(e.id) ?? 0))
        const rested = !workedPrevSunday.has(emp.id) && peers.some((e) => workedPrevSunday.has(e.id))
        return [emp.id, SCORE_SUNDAY * (most - (sundaysWorked.get(emp.id) ?? 0)) + (rested ? SCORE_SUNDAY_CONSECUTIVE : 0)]
      }),
    )

    /** Parte da pontuação que não depende da cobertura (domingos, preferências, dias sem demanda). */
    const personal = (emp: Employee, pattern: number[], needSunday: boolean): number => {
      let s = 0
      if (pattern.includes(6)) {
        if (needSunday) s += sundayTurn.get(emp.id) ?? 0
        s -= SCORE_SUNDAY * (sundaysWorked.get(emp.id) ?? 0)
        if (workedPrevSunday.has(emp.id)) s -= SCORE_SUNDAY_CONSECUTIVE
      }
      for (const p of emp.preferredDaysOff) if (pattern.includes(p)) s -= SCORE_PREFERENCE
      for (const i of pattern) {
        const wd = i
        if (!ctx.coverages.some((c) => c.weekday === wd && c.minCount > 0) && !peaksOn(ctx.peaks, weekDays[i] as DateStr).some((p) => canFill(emp, p.departmentId, null))) s -= SCORE_IDLE_DAY
      }
      return s
    }

    const score = (emp: Employee, pattern: number[], entries: Entry[], others: Entry[]): number => {
      const missing = missingIn([...others, ...entries], weekRange)
      // sem domingo no padrão a vez não conta: evita recalcular a cobertura dos colegas
      const needSunday = pattern.includes(6) && sundayNeeded(emp, computeCoverage(weekCtx, others, { rangeStart: sunday, rangeEnd: sunday }).deficits, openPeaks(others))
      let idle = 0
      if (floaterMode(emp) === 'coberta') {
        for (const mine of entries) {
          if (mine.kind !== 'trabalho' || emp.floater?.fixedHere.includes(weekdayMon0(mine.date))) continue
          const day = { rangeStart: mine.date, rangeEnd: mine.date }
          const dayOthers = others.filter((e) => e.date === mine.date)
          if (missingIn([...dayOthers, mine], day) >= missingIn(dayOthers, day)) idle++
        }
      }
      return -missing * SCORE_DEFICIT - idle * SCORE_FLOATER_IDLE + personal(emp, pattern, needSunday)
    }

    /**
     * Pontuação EXATA e rápida para os padrões de um funcionário com os colegas fixos:
     * a cobertura de um dia só depende das entradas daquele dia, então pré-calcula, por dia,
     * a falta sem o funcionário e a falta com ele em cada turno. Mesmo valor que score().
     */
    const fastScorer = (emp: Employee, others: Entry[], needSunday: boolean) => {
      const byDay = new Map<DateStr, Entry[]>()
      for (const e of others) {
        const list = byDay.get(e.date)
        if (list) list.push(e)
        else byDay.set(e.date, [e])
      }
      const missOf = (day: DateStr, list: Entry[]) =>
        missingIn(list, { rangeStart: day, rangeEnd: day })
      const without = weekDays.map((d) => missOf(d, byDay.get(d) ?? []))
      const withShift = new Map<string, number>()
      const coberta = floaterMode(emp) === 'coberta'
      return (pattern: number[], entries: Entry[]): number => {
        let missing = 0
        let idle = 0
        for (let i = 0; i < 7; i++) {
          const d = weekDays[i] as DateStr
          const mine = entries[i]
          if (!mine || mine.kind !== 'trabalho') {
            missing += without[i] as number
            continue
          }
          const k = `${i}|${mine.shiftId ?? ''}|${mine.departmentId ?? ''}|${mine.jobRoleId ?? ''}`
          let m = withShift.get(k)
          if (m === undefined) {
            m = missOf(d, [...(byDay.get(d) ?? []), mine])
            withShift.set(k, m)
          }
          missing += m
          if (coberta && m >= (without[i] as number) && !emp.floater?.fixedHere.includes(i)) idle++
        }
        return -missing * SCORE_DEFICIT - idle * SCORE_FLOATER_IDLE + personal(emp, pattern, needSunday)
      }
    }

    /** Melhor padrão válido para o funcionário, dado o que os outros já têm. */
    const best = (emp: Employee, others: Entry[]): { entries: Entry[]; score: number } => {
      // Mesmo critério de antes (mais dias trabalhados; depois maior pontuação; depois padrão em ordem),
      // mas o validador completo só roda sob demanda, na ordem da pontuação, até o primeiro válido.
      const othersDeficits = computeCoverage(weekCtx, others, weekRange).deficits
      const peaks = openPeaks(others)
      const fast = fastScorer(emp, others, sundayNeeded(emp, othersDeficits, peaks))
      const need = needIndex(emp, othersDeficits)
      // grupos: primeiro os padrões que cumprem os dias fixos do folguista; depois mais dias trabalhados
      // (na loja coberta não: lá os dias valem só pela falta que cobrem, já na pontuação)
      const sized = floaterMode(emp) !== 'coberta'
      const groupOf = (pattern: number[]) => fixedMissing(emp, pattern) * 8 - (sized ? pattern.length : 0)
      const bySize = new Map<number, { entries: Entry[]; score: number; key: string }[]>()
      for (const pattern of patternsFor(emp)) {
        const entries = buildWeek(emp, pattern, need, peaks)
        if (!entries) continue
        const g = groupOf(pattern)
        const list = bySize.get(g) ?? []
        list.push({ entries, score: fast(pattern, entries), key: pattern.join('') })
        bySize.set(g, list)
      }
      for (const size of [...bySize.keys()].sort((a, b) => a - b)) {
        const ranked = (bySize.get(size) ?? []).sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
        for (const cand of ranked) {
          if (validWeek(emp, cand.entries)) {
            return { entries: cand.entries, score: cand.score }
          }
        }
      }
      const fallback = weekDays.map(
        (d): Entry => offEntry(emp, d),
      )
      return { entries: fallback, score: score(emp, [], fallback, others) }
    }

    const weekLowerBound = (() => {
      let lb = 0
      for (const d of weekDays) {
        const wd = weekdayMon0(d)
        const avail = (e: Employee) => !absenceKind(e, d) && !e.fixedDaysOff.includes(wd)
        const rows = ctx.coverages.filter((c) => c.weekday === wd && c.minCount > 0)
        const depts = new Set(rows.map((r) => r.departmentId))
        for (const dept of depts) {
          const dr = rows.filter((r) => r.departmentId === dept)
          const byRow = dr.reduce((sum, r) => {
            const elig = employees.filter((e) => avail(e) && canFill(e, dept, r.jobRoleId) && (e.allowedShiftIds.length === 0 || e.allowedShiftIds.includes(r.shiftId))).length
            return sum + Math.max(0, r.minCount - elig)
          }, 0)
          const byDept = dr.reduce((sum, r) => sum + r.minCount, 0) - employees.filter((e) => avail(e) && canFill(e, dept, null)).length
          lb += Math.max(byRow, byDept, 0)
        }
      }
      // capacidade semanal por setor: ninguém passa de min(dias da regra, dias disponíveis, jornada ÷ menor turno)
      let weekLb = 0
      for (const dept of new Set(ctx.coverages.map((c) => c.departmentId))) {
        const need = ctx.coverages.filter((c) => c.departmentId === dept).reduce((sum, c) => sum + c.minCount, 0)
        const cap = employees
          .filter((e) => canFill(e, dept, null))
          .reduce((sum, e) => {
            const rule = selectRule(ctx.rules, ws, e.ruleId) as WorkRule
            const shifts = usableShifts(e, ctx.shifts, rule)
            if (shifts.length === 0) return sum
            const minNet = Math.min(...shifts.map((x) => x.netMinutes))
            const byHours = Math.floor(Math.min(e.weeklyMinutes, rule.weeklyMaxMinutes) / minNet)
            const availDays = weekDays.filter((d, i) => !absenceKind(e, d) && !e.fixedDaysOff.includes(i)).length
            return sum + Math.min(rule.workDays, availDays, byHours)
          }, 0)
        weekLb += Math.max(0, need - cap)
      }
      // pico: no dia, ninguém além de quem está disponível e tem turno que cubra a janela
      const peakLb = weekDays.reduce(
        (sum, d) =>
          sum +
          peaksOn(ctx.peaks, d).reduce((acc, p) => {
            const able = employees.filter((e) => canFill(e, p.departmentId, null) && !absenceKind(e, d) && !e.fixedDaysOff.includes(weekdayMon0(d)) && canCoverPeak(ctx, e, d, p)).length
            return acc + Math.max(0, p.minCount - able)
          }, 0),
        0,
      )
      return Math.max(lb, weekLb) + peakLb
    })()
    const atLowerBound = () =>
      missingIn([...current.values()].flatMap((v) => v.entries), weekRange) <= weekLowerBound

    // Ordem determinística: menos opções primeiro; depois quem trabalhou MENOS domingos escolhe antes.
    // Quem escolhe primeiro vê o domingo descoberto e o assume (cobertura pesa mais que preferência);
    // assim, quem trabalhou o domingo anterior escolhe por último, com o domingo já coberto, e folga.
    // o folguista de loja coberta escolhe por último: vê só a falta que sobrou
    const order = [...employees].sort(
      (a, b) =>
        Number(floaterMode(a) === 'coberta') - Number(floaterMode(b) === 'coberta') ||
        patternsFor(a).length - patternsFor(b).length ||
        Number(workedPrevSunday.has(a.id)) - Number(workedPrevSunday.has(b.id)) ||
        (sundaysWorked.get(a.id) ?? 0) - (sundaysWorked.get(b.id) ?? 0) ||
        byNameId(a, b),
    )
    const current = new Map<string, { entries: Entry[]; score: number }>()
    const othersOf = (id: string) =>
      [...current.entries()].filter(([k]) => k !== id).flatMap(([, v]) => v.entries)

    for (const emp of order) current.set(emp.id, best(emp, othersOf(emp.id)))

    // Busca local limitada: reotimiza cada funcionário contra os demais até convergir.
    let converged = false
    if (atLowerBound()) converged = true // cobertura já é a melhor possível nesta semana
    let singlePasses = 0
    while (!converged) {
      converged = true
      if (++singlePasses > MAX_SINGLE_PASSES) {
        if (!atLowerBound()) searchCapped = true
        break
      }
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
      missingIn(allEntries(), weekRange)
    let pairImproved = !limitHit && missingNow() > weekLowerBound
    let pairPasses = 0
    while (pairImproved && !limitHit) {
      if (++pairPasses > MAX_PAIR_PASSES) {
        if (missingNow() > weekLowerBound) searchCapped = true
        break
      }
      pairImproved = false
      const deficitDepts = new Set([...computeCoverage(weekCtx, allEntries(), weekRange).deficits, ...openPeaks(allEntries())].map((d) => d.departmentId))
      pairs: for (let i = 0; i < order.length; i++) {
        for (let j = i + 1; j < order.length; j++) {
          if (iterations >= maxIterations) {
            limitHit = true
            break pairs
          }
          iterations++
          const a = order[i] as Employee
          const b = order[j] as Employee
          if (!postsOf(a).some((p) => deficitDepts.has(p.departmentId)) && !postsOf(b).some((p) => deficitDepts.has(p.departmentId))) continue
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
            if (missingNow() <= weekLowerBound) break pairs
          }
        }
      }
      if (missingNow() <= weekLowerBound) break
    }

    // Acabamento dos domingos (por setor): se sobrou gente no domingo ou alguém repetiu o anterior, experimenta
    // outra pessoa no domingo e refaz os colegas. Só aceita se a cobertura e os dias trabalhados não pioram.
    const sundayRank = (dept: string, team: Employee[]): number[] => {
      const onSunday = team.filter((e) => current.get(e.id)?.entries.some((x) => x.date === sunday && x.kind === 'trabalho'))
      const days = team.reduce((sum, e) => sum + patternOf(current.get(e.id)?.entries ?? []).length, 0)
      const missing =
        computeCoverage(weekCtx, allEntries(), weekRange).deficits.filter((d) => d.departmentId === dept).reduce((sum, d) => sum + d.missing, 0) +
        peakMissing(openPeaks(allEntries()).filter((c) => c.departmentId === dept))
      return [
        missing,
        -days,
        onSunday.filter((e) => workedPrevSunday.has(e.id)).length,
        onSunday.length,
        onSunday.reduce((sum, e) => sum + (sundaysWorked.get(e.id) ?? 0), 0),
      ]
    }
    const better = (x: number[], y: number[]) => {
      const i = x.findIndex((v, k) => v !== y[k])
      return i >= 0 && (x[i] as number) < (y[i] as number)
    }
    for (const dept of [...new Set(order.map((e) => e.departmentId))]) {
      const team = order.filter((e) => e.departmentId === dept)
      const required = Math.max(
        ctx.coverages.filter((c) => c.weekday === 6 && c.departmentId === dept).reduce((sum, c) => sum + c.minCount, 0),
        ...peaksOn(ctx.peaks, sunday).filter((p) => p.departmentId === dept).map((p) => p.minCount),
      )
      let top = sundayRank(dept, team)
      if (required === 0 || ((top[2] as number) === 0 && (top[3] as number) <= required)) continue
      let budget = MAX_SUNDAY_TRIES
      let bestTeam = new Map(team.map((e) => [e.id, current.get(e.id) as { entries: Entry[]; score: number }]))
      const outside = order.filter((e) => e.departmentId !== dept).flatMap((e) => current.get(e.id)?.entries ?? [])
      const need = computeCoverage(weekCtx, outside, weekRange).deficits
      const peaks = openPeaks(outside)
      search: for (const x of [...team].sort((m, n) => (sundayTurn.get(n.id) ?? 0) - (sundayTurn.get(m.id) ?? 0))) {
        const index = needIndex(x, need)
        for (const pattern of patternsFor(x).filter((q) => q.includes(6) && fixedMissing(x, q) === 0)) {
          if (budget-- <= 0) break search
          const entries = buildWeek(x, pattern, index, peaks)
          if (!entries || !validWeek(x, entries)) continue
          for (const e of team) current.delete(e.id)
          current.set(x.id, { entries, score: 0 })
          for (const e of team) if (e.id !== x.id) current.set(e.id, best(e, othersOf(e.id)))
          const rank = sundayRank(dept, team)
          if (better(rank, top)) {
            top = rank
            bestTeam = new Map(team.map((e) => [e.id, current.get(e.id) as { entries: Entry[]; score: number }]))
            if ((top[2] as number) === 0 && (top[3] as number) <= required) break search
          }
        }
      }
      for (const [id, week] of bestTeam) current.set(id, week)
    }

    // Folguista de loja coberta: as trocas acima (busca local, domingos) podem tê-lo deixado num dia livre
    // que os colegas já cobrem. Esse dia volta a ser folga (folgar a mais nunca quebra regra; ainda assim valida).
    for (const emp of order) {
      if (floaterMode(emp) !== 'coberta') continue
      const cur = current.get(emp.id)
      if (!cur) continue
      let entries = cur.entries
      for (let i = 0; i < 7; i++) {
        const mine = entries[i]
        if (!mine || mine.kind !== 'trabalho' || emp.floater?.fixedHere.includes(i)) continue
        const day = { rangeStart: mine.date, rangeEnd: mine.date }
        const dayOthers = othersOf(emp.id).filter((e) => e.date === mine.date)
        if (missingIn([...dayOthers, mine], day) < missingIn(dayOthers, day)) continue
        const trimmed = entries.map((e, j) => (j === i ? offEntry(emp, e.date) : e))
        if (validWeek(emp, trimmed)) entries = trimmed
      }
      if (entries !== cur.entries) current.set(emp.id, { entries, score: cur.score })
    }

    for (const emp of order) generated.push(...(current.get(emp.id)?.entries ?? []))

    for (const emp of employees) {
      const f = emp.floater
      if (!f) continue
      const mine = current.get(emp.id)?.entries ?? []
      const worked = mine.filter((e) => e.kind === 'trabalho').map((e) => weekdayMon0(e.date))
      for (const i of f.fixedHere) {
        const d = weekDays[i] as DateStr
        if (worked.includes(i) || absenceKind(emp, d) || externalOn(emp, d)) continue
        floaterWarnings.push({ code: 'FOLGUISTA_FIXO', employeeId: emp.id, date: d, message: `${emp.name} tem dia fixo nesta loja em ${dm(d)}, mas as regras não permitem escalá-lo nesse dia (veja jornada, descanso e domingos).` })
      }
      if (floaterMode(emp) === 'reservado') {
        const rule = selectRule(ctx.rules, ws, emp.ruleId)
        if (!rule) continue
        const elsewhere = weekDays.filter((d) => externalOn(emp, d)).length
        const free = weekDays.filter((d, i) => !worked.includes(i) && !absenceKind(emp, d) && !externalOn(emp, d) && !emp.fixedDaysOff.includes(i) && !f.fixedElsewhere.includes(i)).length
        const reserved = Math.min(free, Math.max(0, rule.workDays - elsewhere - worked.length))
        if (reserved > 0) {
          const names = f.pendingStores?.[ws] ?? []
          const who = names.length > 0 ? `${names.join(', ')} ainda não ${names.length > 1 ? 'têm' : 'tem'} escala` : 'As lojas cobertas ainda não têm escala'
          floaterWarnings.push({
            code: 'FOLGUISTA_RESERVADO',
            employeeId: emp.id,
            date: ws,
            message: `${who} na semana de ${dm(ws)}: ${reserved} ${reserved > 1 ? 'dias' : 'dia'} de ${emp.name} ${reserved > 1 ? 'ficaram reservados' : 'ficou reservado'}. Gere ${names.length > 0 ? names.join(', ') : 'essas lojas'} e depois esta loja de novo.`,
          })
        }
      }
    }
  }

  const validation = validateSchedule(ctx, generated, range)
  const warnings = [...config.warnings, ...floaterWarnings, ...validation.warnings]
  const diagnostics: string[] = []
  const proof = proveInfeasible(ctx, range)

  let status: GenerationResult['status']
  if (validation.conflicts.length > 0) {
    status = 'nao_encontrada_no_limite'
    diagnostics.push('A busca não encontrou uma escala sem violações obrigatórias.')
  } else if (validation.deficits.length === 0 && peakMissing(validation.peaks) === 0) {
    status = 'viavel'
  } else if (proof.length > 0) {
    status = 'inviavel_comprovado'
    diagnostics.push(...proof)
  } else if (limitHit || searchCapped) {
    status = 'nao_encontrada_no_limite'
    diagnostics.push(
      'A busca atingiu o limite de execução antes de encontrar uma escala que cubra todas as necessidades. Isso não prova que a solução não exista.',
    )
  } else {
    status = 'deficit_operacional'
    diagnostics.push(peakMissing(validation.peaks) > 0 ? 'Foi gerada uma escala válida, mas parte da cobertura mínima ou dos horários de pico não foi atendida.' : 'Foi gerada uma escala válida, mas parte da cobertura mínima não foi atendida.')
  }

  return {
    status,
    rangeStart,
    rangeEnd,
    entries: generated,
    conflicts: validation.conflicts,
    deficits: validation.deficits,
    peaks: validation.peaks,
    warnings,
    diagnostics,
    iterations,
    hoursByEmployee: validation.hoursByEmployee,
  }
}
