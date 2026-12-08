import { WEEKDAY_LABELS, eachDay, weekdayMon0 } from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import { postOf } from '../scheduling/posts'
import { openDaysOnly } from './closedDays'
import type { Entry, Peak, PeakCell, ScheduleContext, Shift, StoreHour } from '../scheduling/types'

/** Picos que valem na data: os da data específica substituem os recorrentes do mesmo setor. */
export function peaksOn(peaks: Peak[] | undefined, date: DateStr): Peak[] {
  if (!peaks || peaks.length === 0) return []
  const special = peaks.filter((p) => p.date === date)
  const replaced = new Set(special.map((p) => p.departmentId))
  const wd = weekdayMon0(date)
  return [...special, ...peaks.filter((p) => p.date === null && p.weekday === wd && !replaced.has(p.departmentId))]
}

/** A jornada cobre a janela inteira do pico? O intervalo conta como presença. */
export const coversPeak = (start: number, end: number, p: Pick<Peak, 'start' | 'end'>) => start <= p.start && end >= p.end

/** Atendimento dos picos por data (necessário x de turno durante a janela inteira). */
export function computePeaks(ctx: ScheduleContext, entries: Entry[], range: { rangeStart: DateStr; rangeEnd: DateStr }): PeakCell[] {
  const peaks = openDaysOnly(ctx).peaks
  if (!peaks || peaks.length === 0) return []
  const empById = new Map(ctx.employees.map((e) => [e.id, e]))
  const shifts = new Map(ctx.shifts.map((s) => [s.id, s]))
  const out: PeakCell[] = []
  for (const date of eachDay(range.rangeStart, range.rangeEnd)) {
    for (const p of peaksOn(peaks, date)) {
      const people = new Set<string>()
      for (const e of entries) {
        const emp = empById.get(e.employeeId)
        // setor do posto do dia (o folguista pode estar em outro setor)
        if (e.date !== date || e.kind !== 'trabalho' || !emp || postOf(emp, e).departmentId !== p.departmentId) continue
        const s = e.shiftId ? shifts.get(e.shiftId) : undefined
        const start = e.start ?? s?.start
        const end = e.end ?? s?.end
        if (start !== undefined && end !== undefined && coversPeak(start, end, p)) people.add(e.employeeId)
      }
      out.push({ date, departmentId: p.departmentId, start: p.start, end: p.end, required: p.minCount, assigned: people.size })
    }
  }
  return out
}

export const peakMissing = (cells: PeakCell[]): number => cells.reduce((sum, c) => sum + Math.max(0, c.required - c.assigned), 0)

/** Problema no cadastro do pico: erro impede gerar; aviso só informa que ele não será atendido. */
export function peakProblem(p: Peak, ctx: { shifts: Shift[]; storeHours?: StoreHour[] }): { level: 'error' | 'warn'; message: string } | null {
  const error = (message: string) => ({ level: 'error' as const, message })
  if (!p.departmentId) return error('Escolha o setor.')
  if ((p.weekday === null) === (p.date === null)) return error('Escolha um dia da semana ou uma data.')
  if (!(p.end > p.start)) return error('O fim do pico deve ser depois do início.')
  if (!Number.isInteger(p.minCount) || p.minCount < 1) return error('Informe ao menos 1 pessoa.')
  const wd = p.date !== null ? weekdayMon0(p.date) : (p.weekday as number)
  const h = ctx.storeHours?.find((x) => x.weekday === wd)
  if (h && !h.isOpen) return error(`A loja fecha nesse dia (${WEEKDAY_LABELS[wd]}).`)
  if (h && h.close !== null && p.end > h.close) return error('O pico termina depois do fechamento da loja.')
  if (!ctx.shifts.some((s) => coversPeak(s.start, s.end, p))) return { level: 'warn', message: 'Nenhum turno cobre esse horário inteiro: o pico não será atendido. Divida em dois ou ajuste os turnos.' }
  return null
}
