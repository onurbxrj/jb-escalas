import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { checkHours, defaultHours, hourSchema, toHourInput, toHourValues } from './hours'

const schema = z.object({ hours: z.array(hourSchema) }).superRefine((v, ctx) => checkHours(v.hours, ctx, ['hours']))
const messages = (hours: ReturnType<typeof defaultHours>) => {
  const r = schema.safeParse({ hours })
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
}

describe('horário de funcionamento', () => {
  it('aceita o padrão e dia fechado sem horário', () => {
    const h = defaultHours()
    h[6] = { weekday: 6, is_open: false, open_time: '', close_time: '' }
    expect(messages(h)).toEqual([])
  })

  it('recusa fechamento antes ou igual à abertura', () => {
    const h = defaultHours()
    h[2] = { weekday: 2, is_open: true, open_time: '10:00', close_time: '10:00' }
    expect(messages(h)).toEqual(['hours.2.close_time: O fechamento deve ser depois da abertura.'])
  })

  it('recusa loja fechada a semana inteira', () => {
    const h = defaultHours().map((d) => ({ ...d, is_open: false }))
    expect(messages(h)).toEqual(['hours.0.is_open: A loja precisa abrir em pelo menos um dia.'])
  })

  it('converte do banco (HH:MM:SS) e completa dias ausentes com o padrão', () => {
    const v = toHourValues([{ weekday: 0, is_open: true, open_time: '08:00:00', close_time: '18:30:00' }, { weekday: 6, is_open: false, open_time: null, close_time: null }])
    expect(v[0]).toEqual({ weekday: 0, is_open: true, open_time: '08:00', close_time: '18:30' })
    expect(v[6]).toEqual({ weekday: 6, is_open: false, open_time: '', close_time: '' })
    expect(v[3]).toEqual(defaultHours()[3])
  })

  it('envia horário vazio como null', () => {
    expect(toHourInput([{ weekday: 6, is_open: false, open_time: '', close_time: '' }])).toEqual([{ weekday: 6, is_open: false, open_time: null, close_time: null }])
  })
})
