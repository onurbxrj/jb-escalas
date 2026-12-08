import { addDays, eachDay, isSunday, weekdayMon0, WEEKDAY_LABELS, dm } from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import type {
  Coverage,
  Deficit,
  Employee,
  Entry,
  PeakCell,
  ScheduleContext,
  Shift,
  Violation,
  Warning,
  WorkRule,
} from '../scheduling/types'
import { closedDayWarnings, openDaysOnly } from './closedDays'
import { computePeaks } from './peaks'
import { holds, postFits, postOf } from '../scheduling/posts'

/** O turno termina dentro do horário da loja? (dia sem horário cadastrado não é verificado) */
export function fitsStoreHours(ctx: ScheduleContext, weekday: number, end: number): boolean {
  const h = ctx.storeHours?.find((x) => x.weekday === weekday)
  return !h || (h.isOpen && (h.close === null || end <= h.close))
}

/** Avisos (não bloqueiam): dia aberto sem cobertura ou sem equipe e turno além do horário da loja. */
function storeWarnings(ctx: ScheduleContext, entries: Entry[], range: DateRange): Warning[] {
  const out: Warning[] = []
  const hours = ctx.storeHours ?? []
  if (hours.length === 0) return out
  const isOpen = (wd: number) => hours.some((h) => h.weekday === wd && h.isOpen)
  const shiftById = new Map(ctx.shifts.map((s) => [s.id, s]))
  const working = entries.filter((e) => e.kind === 'trabalho')
  for (const wd of [0, 1, 2, 3, 4, 5, 6]) {
    if (isOpen(wd) && !ctx.coverages.some((c) => c.weekday === wd && c.minCount > 0) && !ctx.peaks?.some((x) => x.weekday === wd)) {
      out.push({ code: 'DIA_SEM_COBERTURA', message: `A loja abre (${WEEKDAY_LABELS[wd]}), mas não há cobertura mínima nesse dia: o gerador pode deixar todos de folga.` })
    }
  }
  for (const date of eachDay(range.rangeStart, range.rangeEnd)) {
    const wd = weekdayMon0(date)
    const today = working.filter((e) => e.date === date)
    if (isOpen(wd) && today.length === 0) {
      out.push({ code: 'LOJA_SEM_EQUIPE', date, message: `A loja abre em ${dm(date)} (${WEEKDAY_LABELS[wd]}) e ninguém está escalado.` })
    }
    const late = new Set(
      today.flatMap((e) => {
        const ef = effective(e, shiftById)
        return ef && !fitsStoreHours(ctx, wd, ef.end) ? [(e.shiftId && shiftById.get(e.shiftId)?.name) || 'horário manual'] : []
      }),
    )
    for (const name of [...late].sort()) {
      const closed = !isOpen(wd)
      out.push({ code: 'FORA_DO_HORARIO', date, message: `Em ${dm(date)} (${WEEKDAY_LABELS[wd]}) o turno ${name} ${closed ? 'está escalado com a loja fechada' : 'termina depois do fechamento da loja'}.` })
    }
  }
  return out
}

export interface DateRange {
  rangeStart: DateStr
  rangeEnd: DateStr
}

export interface CoverageCell {
  date: DateStr
  departmentId: string
  jobRoleId: string | null
  shiftId: string
  required: number
  assigned: number
}

export interface ValidationResult {
  conflicts: Violation[]
  deficits: Deficit[]
  warnings: Warning[]
  coverage: CoverageCell[]
  peaks: PeakCell[]
  /** Minutos trabalhados no intervalo, por funcionário. */
  hoursByEmployee: Record<string, number>
}

const DAY_MIN = 1440

/** Regra vigente na data: a própria do funcionário (se vigente) ou a padrão mais recente. */
export function selectRule(
  rules: WorkRule[],
  date: DateStr,
  ruleId: string | null,
): WorkRule | undefined {
  const valid = (r: WorkRule) => r.validFrom <= date && (r.validTo === null || date <= r.validTo)
  if (ruleId) {
    const own = rules.find((r) => r.id === ruleId && valid(r))
    if (own) return own
  }
  return rules
    .filter((r) => r.isDefault && valid(r))
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : a.validFrom > b.validFrom ? -1 : 0))[0]
}

interface Effective {
  start: number
  end: number
  breakMinutes: number
  net: number
}

function effective(e: Entry, shiftById: Map<string, Shift>): Effective | undefined {
  const sh = e.shiftId ? shiftById.get(e.shiftId) : undefined
  const start = e.start ?? sh?.start
  const end = e.end ?? sh?.end
  const breakMinutes = e.breakMinutes ?? sh?.breakMinutes ?? 0
  if (start === undefined || end === undefined) return undefined
  return { start, end, breakMinutes, net: end - start - breakMinutes }
}

/** Valida um funcionário. Usado pela validação geral e pelo motor (fonte única das regras). */
export function validateEmployee(
  ctx: ScheduleContext,
  emp: Employee,
  entries: Entry[],
  range: DateRange,
): Violation[] {
  const out: Violation[] = []
  const shiftById = new Map(ctx.shifts.map((s) => [s.id, s]))
  const byDate = new Map<DateStr, Entry>()
  for (const h of historyOf(ctx.history, emp.id)) byDate.set(h.date, h)
  const seen = new Set<DateStr>()
  for (const e of entries) {
    if (seen.has(e.date)) {
      out.push({
        code: 'DUPLICADO',
        employeeId: emp.id,
        date: e.date,
        message: `${emp.name} está alocado mais de uma vez em ${dm(e.date)}.`,
      })
    }
    seen.add(e.date)
    byDate.set(e.date, e)
  }
  const absences = ctx.absences.filter((a) => a.employeeId === emp.id)
  const absenceOn = (d: DateStr) => absences.find((a) => a.startDate <= d && d <= a.endDate)
  const absent = (d: DateStr) => !!absenceOn(d)
  // trabalho já lançado em OUTRA loja (folguista): entra na conta da semana, do descanso e dos dias seguidos,
  // mas não é validado nem conta na cobertura desta escala
  const extByDate = new Map<DateStr, Entry>()
  for (const x of ctx.external ?? []) if (x.employeeId === emp.id && x.kind === 'trabalho') extByDate.set(x.date, x)
  const ownWork = (d: DateStr) => byDate.get(d)?.kind === 'trabalho'
  const isWork = (d: DateStr) => ownWork(d) || extByDate.has(d)
  const eff = (d: DateStr) => {
    const e = byDate.get(d)
    if (e && e.kind === 'trabalho') return effective(e, shiftById)
    const x = extByDate.get(d)
    return x ? effective(x, shiftById) : undefined
  }
  let noRuleReported = false
  const ruleAt = (d: DateStr) => {
    const r = selectRule(ctx.rules, d, emp.ruleId)
    if (!r && !noRuleReported) {
      noRuleReported = true
      out.push({
        code: 'SEM_REGRA',
        employeeId: emp.id,
        date: d,
        message: `Não há regra trabalhista vigente em ${dm(d)} para ${emp.name}.`,
      })
    }
    return r
  }

  // Dia a dia
  for (const e of entries) {
    if (e.kind !== 'trabalho') continue
    const d = e.date
    if (!emp.active) {
      out.push({ code: 'INATIVO', employeeId: emp.id, date: d, message: `${emp.name} está inativo e não pode ser escalado.` })
    }
    const ab = absenceOn(d)
    if (ab) {
      out.push({ code: 'AUSENCIA', employeeId: emp.id, date: d, message: ab.kind === 'outra_loja' ? `${emp.name} está escalado em outra loja${ab.note ? ` (${ab.note})` : ''} em ${dm(d)}.` : `${emp.name} está em férias, afastado ou indisponível em ${dm(d)}.` })
    }
    if (emp.fixedDaysOff.includes(weekdayMon0(d))) {
      out.push({ code: 'FOLGA_FIXA', employeeId: emp.id, date: d, message: `${dm(d)} (${WEEKDAY_LABELS[weekdayMon0(d)]}) é folga fixa de ${emp.name}.` })
    }
    if (!holds(emp, postOf(emp, e))) {
      out.push({ code: 'FUNCAO_NAO_HABILITADA', employeeId: emp.id, date: d, message: `${emp.name} não está habilitado para a função escolhida em ${dm(d)}.` })
    }
    if (e.shiftId && !shiftById.has(e.shiftId)) {
      out.push({ code: 'TURNO_INEXISTENTE', employeeId: emp.id, date: d, message: `O turno de ${emp.name} em ${dm(d)} não existe nesta loja.` })
    } else if (e.shiftId && emp.allowedShiftIds.length > 0 && !emp.allowedShiftIds.includes(e.shiftId)) {
      out.push({ code: 'TURNO_NAO_PERMITIDO', employeeId: emp.id, date: d, message: `${emp.name} não pode trabalhar neste turno em ${dm(d)}.` })
    }
    const ef = effective(e, shiftById)
    const rule = ruleAt(d)
    if (!ef) {
      out.push({ code: 'TURNO_INEXISTENTE', employeeId: emp.id, date: d, message: `${emp.name} está sem turno ou horário em ${dm(d)}.` })
    } else if (rule) {
      if (ef.net > rule.dailyMaxMinutes) {
        out.push({ code: 'HORAS_DIA', employeeId: emp.id, date: d, message: `${emp.name} excede a jornada diária máxima em ${dm(d)}.` })
      }
      if (ef.breakMinutes < rule.minBreakMinutes) {
        out.push({ code: 'INTERVALO', employeeId: emp.id, date: d, message: `Intervalo de ${emp.name} em ${dm(d)} é menor que o mínimo.` })
      }
    }
  }

  // Semanas completas dentro do intervalo
  for (let ws = range.rangeStart; ws <= range.rangeEnd; ws = addDays(ws, 7)) {
    const days = eachDay(ws, addDays(ws, 6))
    const rule = ruleAt(ws)
    if (!rule) continue
    const workDays = days.filter(isWork)
    const minutes = workDays.reduce((sum, d) => sum + (eff(d)?.net ?? 0), 0)
    if (workDays.length > rule.workDays) {
      out.push({ code: 'DIAS_SEMANA', employeeId: emp.id, date: ws, message: `${emp.name} trabalha ${workDays.length} dias na semana de ${dm(ws)} (máximo ${rule.workDays}).` })
    }
    const cap = Math.min(emp.weeklyMinutes, rule.weeklyMaxMinutes)
    if (minutes > cap) {
      out.push({ code: 'HORAS_SEMANA', employeeId: emp.id, date: ws, message: `${emp.name} excede a jornada semanal na semana de ${dm(ws)} (sem hora extra).` })
    }
    if (rule.requireConsecutiveDaysOff && workDays.length === rule.workDays) {
      const offIdx = days.map((d, i) => (isWork(d) ? -1 : i)).filter((i) => i >= 0)
      const consecutive = offIdx.every((v, i) => i === 0 || v === (offIdx[i - 1] ?? -9) + 1)
      if (!consecutive && !days.some(absent)) {
        out.push({ code: 'FOLGAS_NAO_CONSECUTIVAS', employeeId: emp.id, date: ws, message: `As folgas de ${emp.name} na semana de ${dm(ws)} devem ser consecutivas.` })
      }
    }
  }

  // Dias consecutivos (inclui histórico)
  const histDates = [...byDate.keys(), ...extByDate.keys()].sort()
  const first = histDates[0]
  if (first) {
    let run = 0
    let reported = false
    for (const d of eachDay(first < range.rangeStart ? first : range.rangeStart, range.rangeEnd)) {
      if (isWork(d)) {
        run++
        const rule = selectRule(ctx.rules, d, emp.ruleId)
        // ">" e não "=== max+1": se o histórico já ultrapassou o limite (ex.: regra ficou mais rígida),
        // o primeiro dia trabalhado do período prolonga a sequência e também é violação.
        if (rule && run > rule.maxConsecutiveDays && d >= range.rangeStart && !reported) {
          reported = true
          out.push({ code: 'CONSECUTIVOS', employeeId: emp.id, date: d, message: `${emp.name} passa de ${rule.maxConsecutiveDays} dias seguidos de trabalho em ${dm(d)}.` })
        }
      } else {
        run = 0
        reported = false
      }
    }
  }

  // Descanso entre jornadas (inclui o dia anterior ao intervalo, vindo do histórico)
  for (const d of eachDay(range.rangeStart, range.rangeEnd)) {
    const today = eff(d)
    const prev = eff(addDays(d, -1))
    // basta um dos dois dias ser desta escala (o outro pode ser da outra loja)
    if (!today || !prev || !isWork(d) || !(ownWork(d) || ownWork(addDays(d, -1)))) continue
    const rule = selectRule(ctx.rules, d, emp.ruleId)
    if (!rule) continue
    const rest = today.start + DAY_MIN - prev.end
    if (rest < rule.minRestBetweenShiftsMinutes) {
      out.push({ code: 'DESCANSO', employeeId: emp.id, date: d, message: `${emp.name} tem descanso menor que o mínimo entre ${dm(addDays(d, -1))} e ${dm(d)}.` })
    }
  }

  // Rodízio de domingos
  for (const d of eachDay(range.rangeStart, range.rangeEnd)) {
    if (!isSunday(d)) continue
    const rule = selectRule(ctx.rules, d, emp.ruleId)
    if (!rule || !isWork(d)) continue
    let allWorked = true
    for (let i = 1; i < rule.sundayOffEveryWeeks; i++) {
      if (!isWork(addDays(d, -7 * i))) allWorked = false
    }
    if (allWorked) {
      out.push({ code: 'DOMINGO', employeeId: emp.id, date: d, message: `${emp.name} trabalharia ${rule.sundayOffEveryWeeks} domingos seguidos (até ${dm(d)}); é preciso folgar em um deles.` })
    }
  }

  return out
}

// caches por identidade do array (o motor chama estas funções milhares de vezes com os mesmos dados)
const rowsCache = new WeakMap<Coverage[], Coverage[][]>()
function sortedRowsByWeekday(coverages: Coverage[]): Coverage[][] {
  const hit = rowsCache.get(coverages)
  if (hit) return hit
  const sorted = [...coverages]
    .filter((c) => c.minCount > 0)
    .sort(
      (a, b) =>
        Number(b.jobRoleId !== null) - Number(a.jobRoleId !== null) ||
        a.departmentId.localeCompare(b.departmentId) ||
        a.shiftId.localeCompare(b.shiftId) ||
        (a.jobRoleId ?? '').localeCompare(b.jobRoleId ?? ''),
    )
  const out = [0, 1, 2, 3, 4, 5, 6].map((wd) => sorted.filter((c) => c.weekday === wd))
  rowsCache.set(coverages, out)
  return out
}

const historyCache = new WeakMap<Entry[], Map<string, Entry[]>>()
function historyOf(history: Entry[], employeeId: string): Entry[] {
  let byEmp = historyCache.get(history)
  if (!byEmp) {
    byEmp = new Map()
    for (const h of history) {
      const list = byEmp.get(h.employeeId)
      if (list) list.push(h)
      else byEmp.set(h.employeeId, [h])
    }
    historyCache.set(history, byEmp)
  }
  return byEmp.get(employeeId) ?? []
}

/** Cobertura: cada funcionário preenche no máximo um posto; postos por função são atendidos primeiro. */
export function computeCoverage(
  ctx: ScheduleContext,
  entries: Entry[],
  range: DateRange,
): { cells: CoverageCell[]; deficits: Deficit[] } {
  const empById = new Map(ctx.employees.map((e) => [e.id, e]))
  const cells: CoverageCell[] = []
  const deficits: Deficit[] = []
  const rowsByWeekday = sortedRowsByWeekday(openDaysOnly(ctx).coverages)
  // (2) índice por data: evita varrer todas as entradas a cada dia
  const workingByDate = new Map<DateStr, Entry[]>()
  for (const e of entries) {
    if (e.kind !== 'trabalho' || !empById.has(e.employeeId)) continue
    const list = workingByDate.get(e.date)
    if (list) list.push(e)
    else workingByDate.set(e.date, [e])
  }
  for (const date of eachDay(range.rangeStart, range.rangeEnd)) {
    const wd = weekdayMon0(date)
    const working = [...(workingByDate.get(date) ?? [])]
      .sort((a, b) => a.employeeId.localeCompare(b.employeeId))
    const used = new Set<string>()
    for (const row of rowsByWeekday[wd] ?? []) {
      const matches = working.filter((e) => {
        const emp = empById.get(e.employeeId)
        return (
          !used.has(e.employeeId) &&
          emp !== undefined &&
          e.shiftId === row.shiftId &&
          postFits(postOf(emp, e), row.departmentId, row.jobRoleId)
        )
      })
      const taken = matches.slice(0, row.minCount)
      for (const t of taken) used.add(t.employeeId)
      cells.push({
        date,
        departmentId: row.departmentId,
        jobRoleId: row.jobRoleId,
        shiftId: row.shiftId,
        required: row.minCount,
        assigned: taken.length,
      })
      if (taken.length < row.minCount) {
        deficits.push({
          date,
          departmentId: row.departmentId,
          jobRoleId: row.jobRoleId,
          shiftId: row.shiftId,
          required: row.minCount,
          assigned: taken.length,
          missing: row.minCount - taken.length,
        })
      }
    }
  }
  return { cells, deficits }
}

export function validateSchedule(
  raw: ScheduleContext,
  entries: Entry[],
  range: DateRange,
): ValidationResult {
  const conflicts: Violation[] = []
  const warnings: Warning[] = closedDayWarnings(raw)
  const ctx = openDaysOnly(raw)
  const shiftById = new Map(ctx.shifts.map((s) => [s.id, s]))
  const hoursByEmployee: Record<string, number> = {}
  const empIds = new Set(ctx.employees.map((e) => e.id))

  for (const e of entries) {
    if (!empIds.has(e.employeeId)) {
      conflicts.push({ code: 'INATIVO', employeeId: e.employeeId, date: e.date, message: 'Funcionário desconhecido nesta escala.' })
    }
  }
  for (const emp of ctx.employees) {
    const mine = entries.filter((e) => e.employeeId === emp.id)
    conflicts.push(...validateEmployee(ctx, emp, mine, range))
    hoursByEmployee[emp.id] = mine.reduce(
      (sum, e) => sum + (e.kind === 'trabalho' ? (effective(e, shiftById)?.net ?? 0) : 0),
      0,
    )
  }
  if (ctx.history.length === 0) {
    warnings.push({
      code: 'HISTORICO_AUSENTE',
      message: 'Não há escala anterior no histórico; dias consecutivos, descanso e rodízio de domingos no início do período não puderam ser verificados.',
    })
  }
  if (ctx.rules.some((r) => !r.rhValidated)) {
    warnings.push({
      code: 'REGRA_NAO_VALIDADA',
      message: 'Há regras trabalhistas ainda não validadas pelo RH. A escala não poderá ser aprovada oficialmente.',
    })
  }
  warnings.push(...storeWarnings(ctx, entries, range))
  const { cells, deficits } = computeCoverage(ctx, entries, range)
  return { conflicts, deficits, warnings, coverage: cells, peaks: computePeaks(ctx, entries, range), hoursByEmployee }
}
