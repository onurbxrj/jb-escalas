import { WEEKDAY_LABELS, weekdayMon0 } from '../calculations/dates'
import type { ScheduleContext, StoreHour, Warning } from '../scheduling/types'

/** A loja está fechada nesse dia da semana? (dia sem horário cadastrado conta como aberto) */
export const isClosedDay = (hours: StoreHour[] | undefined, weekday: number) =>
  !!hours?.some((h) => h.weekday === weekday && !h.isOpen)

/** Cobertura e pico de dia em que a loja fecha não valem: ninguém é escalado com a loja fechada. */
export function openDaysOnly(ctx: ScheduleContext): ScheduleContext {
  const hours = ctx.storeHours
  if (!hours?.some((h) => !h.isOpen)) return ctx
  return {
    ...ctx,
    coverages: ctx.coverages.filter((c) => !isClosedDay(hours, c.weekday)),
    peaks: ctx.peaks?.filter((p) => !isClosedDay(hours, p.date ? weekdayMon0(p.date) : (p.weekday ?? -1))),
  }
}

/** Aviso por dia fechado que tem cobertura ou pico cadastrado. */
export function closedDayWarnings(ctx: ScheduleContext): Warning[] {
  const out: Warning[] = []
  for (const wd of [0, 1, 2, 3, 4, 5, 6]) {
    if (!isClosedDay(ctx.storeHours, wd)) continue
    const asked = ctx.coverages.some((c) => c.weekday === wd && c.minCount > 0) || !!ctx.peaks?.some((p) => p.date === null && p.weekday === wd)
    if (asked) {
      out.push({
        code: 'COBERTURA_DIA_FECHADO',
        message: `A loja fecha (${WEEKDAY_LABELS[wd]}), mas há cobertura mínima ou pico cadastrado nesse dia. Foram ignorados: ninguém é escalado com a loja fechada. Corrija a cobertura da loja.`,
      })
    }
  }
  return out
}
