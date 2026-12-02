import { describe, expect, it } from 'vitest'
import { SHIFT_CLOSE, everyDay, makeContext, makeEmployee, off, work } from './fixtures'
import { blankSchedule, paintCell, removeEmployee, swapCells } from './manual'
import type { Entry } from './types'

const at = (l: Entry[], id: string, d: string) => l.find((e) => e.employeeId === id && e.date === d)

describe('escala em branco', () => {
  it('cria uma entrada por pessoa ativa e dia, em semanas completas', () => {
    const r = blankSchedule({ ...makeContext({ employees: [makeEmployee('a'), makeEmployee('b', { active: false })] }), periodStart: '2026-03-04', periodEnd: '2026-03-05' })
    expect([r.rangeStart, r.rangeEnd]).toEqual(['2026-03-02', '2026-03-08'])
    expect(r.entries).toHaveLength(7)
    expect(r.entries.every((e) => e.employeeId === 'a' && e.kind === 'folga')).toBe(true)
    expect(r.status).toBe('manual')
  })

  it('respeita férias já cadastradas', () => {
    const r = blankSchedule({ ...makeContext({ employees: [makeEmployee('a')], absences: [{ employeeId: 'a', kind: 'ferias', startDate: '2026-03-03', endDate: '2026-03-03' }] }), periodStart: '2026-03-02', periodEnd: '2026-03-08' })
    expect(at(r.entries, 'a', '2026-03-03')?.kind).toBe('ferias')
  })

  it('traz os déficits de cobertura da escala vazia', () => {
    const r = blankSchedule({ ...makeContext({ employees: [makeEmployee('a')], coverages: everyDay('abertura', 1) }), periodStart: '2026-03-02', periodEnd: '2026-03-08' })
    expect(r.deficits).toHaveLength(7)
  })
})

describe('troca entre células', () => {
  const list: Entry[] = [work('a', '2026-03-02'), off('a', '2026-03-03'), work('b', '2026-03-02', SHIFT_CLOSE), { employeeId: 'b', date: '2026-03-03', kind: 'ferias' }]
  const a2 = { employeeId: 'a', date: '2026-03-02' }

  it('move para outro dia da mesma pessoa', () => {
    const r = swapCells(list, a2, { employeeId: 'a', date: '2026-03-03' })
    expect(at(r, 'a', '2026-03-03')?.shiftId).toBe('abertura')
    expect(at(r, 'a', '2026-03-02')?.kind).toBe('folga')
  })

  it('troca com outra pessoa no mesmo dia', () => {
    const r = swapCells(list, a2, { employeeId: 'b', date: '2026-03-02' })
    expect(at(r, 'a', '2026-03-02')?.shiftId).toBe('fechamento')
    expect(at(r, 'b', '2026-03-02')?.shiftId).toBe('abertura')
  })

  it.each([
    ['ausência', { employeeId: 'b', date: '2026-03-03' }],
    ['a própria célula', a2],
    ['célula sem lançamento', { employeeId: 'a', date: '2026-04-01' }],
  ])('não muda nada ao soltar sobre %s', (_n, target) => {
    expect(swapCells(list, a2, target)).toBe(list)
  })

  it('nunca duplica nem perde lançamento', () => {
    const r = swapCells(list, a2, { employeeId: 'a', date: '2026-03-03' })
    expect(r.map((e) => e.employeeId + e.date).sort()).toEqual(list.map((e) => e.employeeId + e.date).sort())
  })
})

describe('pincel', () => {
  const brush = { kind: 'trabalho' as const, shift: SHIFT_CLOSE }
  const cell = { employeeId: 'a', date: '2026-03-02' }

  it('aplica o turno com horários e intervalo do cadastro e mantém a observação', () => {
    const r = paintCell([{ ...off('a', '2026-03-02'), note: 'obs' }], cell, brush)
    expect(r[0]).toEqual({ ...cell, kind: 'trabalho', shiftId: 'fechamento', start: 576, end: 1140, breakMinutes: 60, note: 'obs' })
  })

  it('folga limpa turno e horários', () => {
    expect(paintCell([work('a', '2026-03-02')], cell, { kind: 'folga' })[0]).toEqual({ ...cell, kind: 'folga' })
  })

  it('não sobrescreve férias nem repete o que já está igual', () => {
    const vacation: Entry[] = [{ ...cell, kind: 'ferias' }]
    expect(paintCell(vacation, cell, brush)).toBe(vacation)
    const same = [work('a', '2026-03-02', SHIFT_CLOSE)]
    expect(paintCell(same, cell, brush)).toBe(same)
  })
})

describe('retirar funcionário', () => {
  it('tira só as entradas da pessoa', () => {
    expect(removeEmployee([work('a', '2026-03-02'), work('b', '2026-03-02')], 'a').map((e) => e.employeeId)).toEqual(['b'])
  })

  it('não esvazia a escala: a última pessoa fica', () => {
    const l = [work('a', '2026-03-02')]
    expect(removeEmployee(l, 'a')).toBe(l)
  })
})
