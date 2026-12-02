import { describe, expect, it } from 'vitest'
import { eachDay } from '../calculations/dates'
import { everyDay, makeContext, makeEmployee, off, work, SHIFT_CLOSE } from './fixtures'
import { changedKeys, computeImpact, coverageSummary, describeDeficit, swapEntries } from './insights'
import type { Entry } from './types'

const WEEK = eachDay('2026-03-02', '2026-03-08')
const RANGE = { rangeStart: '2026-03-02', rangeEnd: '2026-03-08' }
const mondayToFriday = (id: string): Entry[] => WEEK.map((d, i) => (i < 5 ? work(id, d) : off(id, d)))

describe('impacto de uma edição (painel lateral)', () => {
  const emp = makeEmployee('a')
  const ctx = makeContext({ employees: [emp], coverages: everyDay('abertura', 1) })

  it('transformar folga em trabalho: horas sobem, folgas caem e a cobertura do dia é preenchida', () => {
    const entries = mondayToFriday('a')
    const imp = computeImpact(ctx, entries, RANGE, work('a', '2026-03-07')) // sábado
    expect(imp.hoursBefore).toBe(5 * 504)
    expect(imp.hoursAfter).toBe(6 * 504)
    expect(imp.weekOffBefore).toBe(2)
    expect(imp.weekOffAfter).toBe(1)
    expect(imp.coverageBefore).toEqual({ required: 1, assigned: 0, missing: 1 })
    expect(imp.coverageAfter).toEqual({ required: 1, assigned: 1, missing: 0 })
  })

  it('mostra os conflitos NOVOS criados pela edição (6º dia e excesso de horas)', () => {
    const imp = computeImpact(ctx, mondayToFriday('a'), RANGE, work('a', '2026-03-07'))
    const codes = imp.newConflicts.map((c) => c.code)
    expect(codes).toContain('DIAS_SEMANA')
    expect(codes).toContain('HORAS_SEMANA')
    expect(imp.resolvedConflicts).toEqual([])
  })

  it('mostra os conflitos RESOLVIDOS quando a edição corrige o problema', () => {
    const bad = [...mondayToFriday('a').slice(0, 5), work('a', '2026-03-07'), off('a', '2026-03-08')]
    const imp = computeImpact(ctx, bad, RANGE, off('a', '2026-03-07'))
    expect(imp.resolvedConflicts.map((c) => c.code)).toEqual(expect.arrayContaining(['DIAS_SEMANA', 'HORAS_SEMANA']))
    expect(imp.newConflicts).toEqual([])
  })

  it('mudar o horário recalcula as horas (turno de fechamento = mesma jornada líquida)', () => {
    const imp = computeImpact(ctx, mondayToFriday('a'), RANGE, work('a', '2026-03-02', SHIFT_CLOSE))
    expect(imp.hoursAfter).toBe(imp.hoursBefore)
    expect(imp.coverageAfter.assigned).toBe(0) // fechamento não cobre o posto de abertura
    expect(imp.coverageBefore.assigned).toBe(1)
  })

  it('não altera as entradas originais', () => {
    const entries = mondayToFriday('a')
    const snapshot = structuredClone(entries)
    computeImpact(ctx, entries, RANGE, off('a', '2026-03-02'))
    expect(entries).toEqual(snapshot)
  })
})

describe('resumo de cobertura por dia e setor', () => {
  const ctx = makeContext({
    employees: [makeEmployee('a'), makeEmployee('b'), makeEmployee('c', { departmentId: 'caixa' })],
    coverages: [...everyDay('abertura', 2), ...everyDay('abertura', 1, 'caixa')],
  })
  const entries: Entry[] = [
    work('a', '2026-03-02'),
    work('b', '2026-03-02'),
    work('c', '2026-03-02'),
    work('a', '2026-03-03'),
    off('b', '2026-03-03'),
    off('c', '2026-03-03'),
  ]

  it('necessário, escalado, déficit e excedente por dia', () => {
    const s = coverageSummary(ctx, entries, ['2026-03-02', '2026-03-03'])
    const mon = s.days.find((d) => d.date === '2026-03-02')!
    expect(mon).toMatchObject({ required: 3, assigned: 3, missing: 0, excess: 0 })
    const tue = s.days.find((d) => d.date === '2026-03-03')!
    expect(tue).toMatchObject({ required: 3, assigned: 1, missing: 2 })
  })

  it('detalha por setor e lista só os dias com déficit', () => {
    const s = coverageSummary(ctx, entries, ['2026-03-02', '2026-03-03'])
    const tue = s.days.find((d) => d.date === '2026-03-03')!
    expect(tue.byDepartment.find((d) => d.departmentId === 'peixaria')).toMatchObject({ required: 2, assigned: 1, missing: 1 })
    expect(tue.byDepartment.find((d) => d.departmentId === 'caixa')).toMatchObject({ required: 1, assigned: 0, missing: 1 })
    expect(s.deficitDays).toEqual(['2026-03-03'])
    expect(s.totalMissing).toBe(2)
  })

  it('excedente = pessoas trabalhando além dos postos exigidos', () => {
    const more = [...entries, work('b', '2026-03-03')]
    const s = coverageSummary(ctx, more, ['2026-03-03'])
    expect(s.days[0]).toMatchObject({ assigned: 2, excess: 0 })
    const extra = coverageSummary(makeContext({ employees: ctx.employees, coverages: everyDay('abertura', 1) }), [work('a', '2026-03-02'), work('b', '2026-03-02')], ['2026-03-02'])
    expect(extra.days[0]).toMatchObject({ required: 1, assigned: 1, excess: 1 })
  })
})

describe('mensagem objetiva de déficit', () => {
  it('singular e plural, com turno, setor e dia da semana', () => {
    expect(describeDeficit({ missing: 1, shift: 'Fechamento', department: 'Peixaria', date: '2026-03-07' })).toBe(
      'Falta 1 funcionário no turno Fechamento do setor Peixaria no sábado (07/03).',
    )
    expect(describeDeficit({ missing: 2, shift: 'Abertura', department: 'Caixa', date: '2026-03-08' })).toBe(
      'Faltam 2 funcionários no turno Abertura do setor Caixa no domingo (08/03).',
    )
  })
})

describe('edição manual: troca e alterações pendentes', () => {
  it('retirar uma pessoa conta como alteração pendente', () => {
    const both = [...mondayToFriday('a'), ...mondayToFriday('b')]
    expect(changedKeys(both, mondayToFriday('a')).size).toBe(7)
  })

  const base = [work('a', '2026-03-02'), off('b', '2026-03-02')]

  it('troca o dia de dois funcionários', () => {
    const swapped = swapEntries(base, 'a', '2026-03-02', 'b')
    expect(swapped.find((e) => e.employeeId === 'a')?.kind).toBe('folga')
    expect(swapped.find((e) => e.employeeId === 'b')?.kind).toBe('trabalho')
  })

  it('sem o lançamento do outro funcionário, nada muda', () => {
    expect(swapEntries(base, 'a', '2026-03-02', 'c')).toBe(base)
  })

  it('aponta só as células alteradas (inclusive observação)', () => {
    const edited = [work('a', '2026-03-02'), { ...off('b', '2026-03-02'), note: 'troca' }]
    expect([...changedKeys(base, edited)]).toEqual(['b|2026-03-02'])
    expect(changedKeys(base, base).size).toBe(0)
  })
})
