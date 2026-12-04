import { describe, expect, it } from 'vitest'
import { validateSchedule } from '../validation/validateSchedule'
import { generateSchedule } from './engine'
import { SHIFT_OPEN, everyDay, makeContext, makeEmployee, makeShift, makeRule, work } from './fixtures'
import type { Entry } from './types'

// trabalho já lançado na OUTRA loja (só leitura nesta escala)
const ext = (date: string, shift = SHIFT_OPEN): Entry => work('a', date, shift)
const WEEK = { periodStart: '2026-03-02', periodEnd: '2026-03-08' }
const RANGE = { rangeStart: '2026-03-02', rangeEnd: '2026-03-08' }
// férias na segunda e terça da 1ª semana: os 5 dias que sobram são quarta a domingo
const vacationMonTue = [{ employeeId: 'a', kind: 'ferias' as const, startDate: '2026-03-02', endDate: '2026-03-03' }]
const mine = (entries: Entry[]) => entries.filter((e) => e.employeeId === 'a' && e.kind === 'trabalho')

describe('conta da semana somando as lojas (external)', () => {
  it('com 3 dias na outra loja, aqui usa no máximo 2 e as horas que sobram, nunca nos mesmos dias', () => {
    const external = [ext('2026-03-02'), ext('2026-03-06'), ext('2026-03-07')]
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('a')], coverages: everyDay('abertura', 1), external }), ...WEEK })
    const here = mine(r.entries)
    expect(here.length).toBeLessThanOrEqual(2)
    expect(here.some((e) => external.some((x) => x.date === e.date))).toBe(false)
    expect(r.conflicts).toEqual([])
  })

  it('não escala fechamento na véspera de uma abertura na outra loja (descanso de 11h)', () => {
    const late = makeShift('tarde', '12:00', '21:00')
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('a', { defaultShiftId: 'tarde' })], shifts: [late], coverages: [{ weekday: 0, departmentId: 'peixaria', jobRoleId: null, shiftId: 'tarde', minCount: 1 }], external: [ext('2026-03-03')] }), ...WEEK })
    expect(mine(r.entries).some((e) => e.date === '2026-03-02')).toBe(false)
    expect(r.conflicts).toEqual([])
  })

  it('o validador acusa descanso curto e dias seguidos atravessando as lojas', () => {
    const late = makeShift('tarde', '12:00', '21:00')
    const ctx = makeContext({ employees: [makeEmployee('a')], shifts: [SHIFT_OPEN, late], rules: [makeRule({ workDays: 7, weeklyMaxMinutes: 6000 })], external: [ext('2026-03-03'), ext('2026-03-04'), ext('2026-03-05')] })
    const own = [work('a', '2026-03-02', late), work('a', '2026-03-06'), work('a', '2026-03-07'), work('a', '2026-03-08')]
    const codes = validateSchedule({ ...ctx, employees: [makeEmployee('a', { weeklyMinutes: 6000 })] }, own, RANGE).conflicts.map((c) => `${c.code}@${c.date}`)
    expect(codes).toContain('DESCANSO@2026-03-03')
    expect(codes).toContain('CONSECUTIVOS@2026-03-08')
  })

  it('o validador soma dias e horas da semana com a outra loja', () => {
    const ctx = makeContext({ employees: [makeEmployee('a')], external: [ext('2026-03-02'), ext('2026-03-03')] })
    const own = ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07'].map((d) => work('a', d))
    const codes = validateSchedule(ctx, own, RANGE).conflicts.map((c) => c.code)
    expect(codes).toContain('DIAS_SEMANA')
  })
  it('não fecha, com domingos já lançados na outra loja nas semanas seguintes, 3 domingos seguidos', () => {
    const external = [ext('2026-03-15'), ext('2026-03-22')]
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('a')], coverages: everyDay('abertura', 1), external, absences: vacationMonTue }), periodStart: '2026-03-02', periodEnd: '2026-03-22' })
    expect(mine(r.entries).some((e) => e.date === '2026-03-08')).toBe(false)
    expect(r.conflicts.filter((c) => c.code === 'DOMINGO')).toEqual([])
  })

  it('não emenda o fim da semana com dias seguidos já lançados na outra loja na semana seguinte', () => {
    const external = [ext('2026-03-09'), ext('2026-03-10'), ext('2026-03-11')]
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('a')], coverages: everyDay('abertura', 1), external, absences: vacationMonTue }), periodStart: '2026-03-02', periodEnd: '2026-03-15' })
    expect(r.conflicts.filter((c) => c.code === 'CONSECUTIVOS')).toEqual([])
  })
})
