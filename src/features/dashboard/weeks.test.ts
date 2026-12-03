import { describe, expect, it } from 'vitest'
import { scheduleForWeek } from './weeks'

const s = (id: string, period_start: string, period_end: string, status: string, version = 1) => ({ id, store_id: 'a', period_start, period_end, status, version })

describe('escala que vale para a semana da loja', () => {
  it('prefere a aprovada; depois em revisão; depois o rascunho mais novo', () => {
    const list = [s('r1', '2026-12-07', '2026-12-13', 'rascunho'), s('ap', '2026-12-01', '2026-12-31', 'aprovada'), s('rv', '2026-12-07', '2026-12-13', 'em_revisao')]
    expect(scheduleForWeek(list, 'a', '2026-12-07')?.id).toBe('ap')
    expect(scheduleForWeek(list.slice(0, 1).concat(list[2]!), 'a', '2026-12-07')?.id).toBe('rv')
    expect(scheduleForWeek([s('v1', '2026-12-07', '2026-12-13', 'rascunho', 1), s('v2', '2026-12-07', '2026-12-13', 'rascunho', 2)], 'a', '2026-12-07')?.id).toBe('v2')
  })

  it('basta cobrir parte da semana; canceladas, substituídas e de outra loja não contam', () => {
    expect(scheduleForWeek([s('x', '2026-12-12', '2026-12-20', 'aprovada')], 'a', '2026-12-07')?.id).toBe('x')
    expect(scheduleForWeek([s('c', '2026-12-07', '2026-12-13', 'cancelada'), s('o', '2026-12-07', '2026-12-13', 'substituida')], 'a', '2026-12-07')).toBeNull()
    expect(scheduleForWeek([{ ...s('b', '2026-12-07', '2026-12-13', 'aprovada'), store_id: 'b' }], 'a', '2026-12-07')).toBeNull()
    expect(scheduleForWeek([s('y', '2026-11-30', '2026-12-06', 'aprovada')], 'a', '2026-12-07')).toBeNull()
  })
})
