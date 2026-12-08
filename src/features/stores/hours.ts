import { z } from 'zod'
import type { HourInput } from '@/services/db'

export const hourSchema = z.object({
  weekday: z.number(),
  is_open: z.boolean(),
  open_time: z.string(),
  close_time: z.string(),
})
export type HourValue = z.infer<typeof hourSchema>

/** Fechamento depois da abertura em todo dia aberto; e ao menos um dia aberto. */
export function checkHours(hours: HourValue[], ctx: z.RefinementCtx, base: (string | number)[] = []) {
  hours.forEach((h, i) => {
    if (h.is_open && (!h.open_time || !h.close_time || h.close_time <= h.open_time)) {
      ctx.addIssue({ code: 'custom', path: [...base, i, 'close_time'], message: 'O fechamento deve ser depois da abertura.' })
    }
  })
  if (!hours.some((h) => h.is_open)) {
    ctx.addIssue({ code: 'custom', path: [...base, 0, 'is_open'], message: 'A loja precisa abrir em pelo menos um dia.' })
  }
}

export const defaultHours = (): HourValue[] =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    is_open: true,
    open_time: '07:00',
    close_time: weekday === 6 ? '14:00' : '19:00',
  }))

type HourRow = { weekday: number; is_open: boolean; open_time: string | null; close_time: string | null }

/** Linhas do banco → valores do formulário (dias sem linha recebem o padrão). */
export const toHourValues = (rows: HourRow[] | null | undefined): HourValue[] =>
  defaultHours().map((d) => {
    const h = rows?.find((x) => x.weekday === d.weekday)
    return h ? { weekday: d.weekday, is_open: h.is_open, open_time: h.open_time?.slice(0, 5) ?? '', close_time: h.close_time?.slice(0, 5) ?? '' } : d
  })

export const toHourInput = (hours: HourValue[]): HourInput[] =>
  hours.map((h) => ({ weekday: h.weekday, is_open: h.is_open, open_time: h.open_time || null, close_time: h.close_time || null }))
