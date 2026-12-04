import { describe, expect, it } from 'vitest'
import { generateSchedule } from './engine'
import { SHIFT_OPEN, makeContext, makeEmployee, work } from './fixtures'
import type { Coverage, Employee, Entry, FloaterPlan } from './types'

const WEEK = { periodStart: '2026-03-02', periodEnd: '2026-03-08' }
const days = (entries: Entry[], id = 'f') =>
  entries.filter((e) => e.employeeId === id && e.kind === 'trabalho').map((e) => e.date)
const cover = (weekdays: number[]): Coverage[] =>
  weekdays.map((weekday) => ({ weekday, departmentId: 'peixaria', jobRoleId: null, shiftId: 'abertura', minCount: 1 }))
const floater = (plan: Partial<FloaterPlan>): Employee =>
  makeEmployee('f', { name: 'Folguista', floater: { here: 'coberta', fixedHere: [], fixedElsewhere: [], completeWeeks: [], ...plan } })

describe('folguista no motor', () => {
  it('em loja coberta, sem falta de gente, não trabalha em dia livre', () => {
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('b'), floater({})], coverages: cover([0, 1, 2, 3, 4]) }), ...WEEK })
    expect(days(r.entries)).toEqual([])
    expect(days(r.entries, 'b')).toHaveLength(5)
  })

  it('com falta só na terça (folga fixa do titular), trabalha só na terça', () => {
    const r = generateSchedule({
      ...makeContext({ employees: [makeEmployee('b', { fixedDaysOff: [1] }), floater({})], coverages: cover([0, 1, 2, 3, 4, 5]) }),
      ...WEEK,
    })
    expect(days(r.entries)).toEqual(['2026-03-03'])
    expect(r.deficits).toEqual([])
  })

  it('dia fixo na loja coberta é escalado mesmo sem falta', () => {
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('b'), floater({ fixedHere: [3] })], coverages: cover([0, 1, 2, 3, 4]) }), ...WEEK })
    expect(days(r.entries)).toEqual(['2026-03-05'])
  })

  it('dia fixo em outra loja nunca é usado aqui, mesmo com falta', () => {
    const r = generateSchedule({ ...makeContext({ employees: [floater({ fixedElsewhere: [2] })], coverages: cover([2]) }), ...WEEK })
    expect(days(r.entries)).toEqual([])
  })

  it('na origem com a semana liberada, completa 5 dias', () => {
    const r = generateSchedule({ ...makeContext({ employees: [floater({ here: 'origem', completeWeeks: ['2026-03-02'] })], coverages: cover([0, 1, 2, 3, 4, 5, 6]) }), ...WEEK })
    expect(days(r.entries)).toHaveLength(5)
    expect(r.warnings.filter((w) => w.code === 'FOLGUISTA_RESERVADO')).toEqual([])
  })

  it('na origem sem a semana liberada, trabalha só nos fixos da origem e avisa os dias reservados', () => {
    const r = generateSchedule({
      ...makeContext({ employees: [floater({ here: 'origem', fixedHere: [0], pendingStores: { '2026-03-02': ['VK'] } })], coverages: cover([0, 1, 2, 3, 4, 5, 6]) }),
      ...WEEK,
    })
    expect(days(r.entries)).toEqual(['2026-03-02'])
    const w = r.warnings.filter((x) => x.code === 'FOLGUISTA_RESERVADO')
    expect(w).toHaveLength(1)
    expect(w[0]?.message).toContain('4 dias')
    expect(w[0]?.message).toContain('VK')
  })

  it('dia fixo que a regra não permite vira aviso, sem afrouxar a regra', () => {
    // 5 dias já feitos em outra loja: o domingo fixo daqui estouraria a semana
    const external = ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'].map((d) => work('f', d, SHIFT_OPEN))
    const r = generateSchedule({ ...makeContext({ employees: [floater({ fixedHere: [6] })], coverages: cover([6]), external }), ...WEEK })
    expect(days(r.entries)).toEqual([])
    expect(r.warnings.some((x) => x.code === 'FOLGUISTA_FIXO' && x.date === '2026-03-08')).toBe(true)
  })

  it('quem não é folguista continua igual', () => {
    const ctx = makeContext({ employees: [makeEmployee('b'), makeEmployee('c')], coverages: cover([0, 1, 2, 3, 4, 5, 6]) })
    const r = generateSchedule({ ...ctx, ...WEEK })
    expect(days(r.entries, 'b')).toHaveLength(5)
    expect(days(r.entries, 'c')).toHaveLength(5)
  })
})
