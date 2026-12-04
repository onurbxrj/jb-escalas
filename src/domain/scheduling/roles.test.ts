import { describe, expect, it } from 'vitest'
import { computePeaks } from '../validation/peaks'
import { computeCoverage, validateSchedule } from '../validation/validateSchedule'
import { generateSchedule } from './engine'
import { SHIFT_OPEN, makeContext, makeEmployee, work } from './fixtures'
import type { Coverage, Employee, Entry } from './types'

// Folguista cadastrado como Peixaria/Peixeiro que também cobre Açougue/Balconista
const f: Employee = makeEmployee('f', { name: 'Folguista', roles: [{ departmentId: 'acougue', jobRoleId: 'balconista' }] })
const MON = { periodStart: '2026-03-02', periodEnd: '2026-03-08' }
const RANGE = { rangeStart: '2026-03-02', rangeEnd: '2026-03-08' }
const row = (departmentId: string, jobRoleId: string | null, weekday = 0, minCount = 1): Coverage => ({ weekday, departmentId, jobRoleId, shiftId: 'abertura', minCount })
const asPost = (e: Entry, departmentId: string, jobRoleId: string): Entry => ({ ...e, departmentId, jobRoleId })

describe('funções extras (posto do dia)', () => {
  it('cobre "Açougue, qualquer função" como Balconista e grava o posto do dia', () => {
    const r = generateSchedule({ ...makeContext({ employees: [f], coverages: [row('acougue', null)] }), ...MON })
    const mon = r.entries.find((e) => e.employeeId === 'f' && e.date === '2026-03-02')
    expect(mon).toMatchObject({ kind: 'trabalho', departmentId: 'acougue', jobRoleId: 'balconista' })
    expect(r.deficits).toEqual([])
    expect(r.conflicts).toEqual([])
  })

  it('não cobre "Açougue/Açougueiro", que não está entre os pares dele', () => {
    const r = generateSchedule({ ...makeContext({ employees: [f], coverages: [row('acougue', 'acougueiro')] }), ...MON })
    expect(r.entries.some((e) => e.departmentId === 'acougue')).toBe(false)
    expect(r.deficits.map((d) => d.date)).toEqual(['2026-03-02'])
  })

  it('nunca ocupa dois postos no mesmo dia', () => {
    const r = generateSchedule({ ...makeContext({ employees: [f], coverages: [row('peixaria', null), row('acougue', null)] }), ...MON })
    expect(r.deficits.filter((d) => d.date === '2026-03-02').reduce((s, d) => s + d.missing, 0)).toBe(1)
  })

  it('sem falta no outro setor, fica no par do cadastro (sem gravar posto)', () => {
    const r = generateSchedule({ ...makeContext({ employees: [f], coverages: [row('peixaria', null)] }), ...MON })
    const mon = r.entries.find((e) => e.employeeId === 'f' && e.date === '2026-03-02')
    expect(mon?.kind).toBe('trabalho')
    expect(mon?.departmentId).toBeUndefined()
  })

  it('a cobertura e o pico usam o posto do dia', () => {
    const ctx = makeContext({ employees: [f], coverages: [row('acougue', null)], peaks: [{ departmentId: 'acougue', weekday: 0, date: null, start: 480, end: 600, minCount: 1 }] })
    const entry = asPost(work('f', '2026-03-02', SHIFT_OPEN), 'acougue', 'balconista')
    expect(computeCoverage(ctx, [entry], RANGE).deficits).toEqual([])
    expect(computePeaks(ctx, [entry], RANGE).find((c) => c.date === '2026-03-02')?.assigned).toBe(1)
    // no par do cadastro, não conta para o açougue
    expect(computeCoverage(ctx, [work('f', '2026-03-02', SHIFT_OPEN)], RANGE).deficits).toHaveLength(1)
  })

  it('o validador aceita o posto habilitado e acusa FUNCAO_NAO_HABILITADA no resto', () => {
    const ctx = makeContext({ employees: [f] })
    const ok = validateSchedule(ctx, [asPost(work('f', '2026-03-02', SHIFT_OPEN), 'acougue', 'balconista')], RANGE)
    expect(ok.conflicts).toEqual([])
    const bad = validateSchedule(ctx, [asPost(work('f', '2026-03-02', SHIFT_OPEN), 'acougue', 'acougueiro')], RANGE)
    expect(bad.conflicts.map((c) => c.code)).toEqual(['FUNCAO_NAO_HABILITADA'])
    // quem não tem pares extras só pode o do cadastro
    const plain = validateSchedule(makeContext({ employees: [makeEmployee('b')] }), [asPost(work('b', '2026-03-02', SHIFT_OPEN), 'acougue', 'balconista')], RANGE)
    expect(plain.conflicts.map((c) => c.code)).toEqual(['FUNCAO_NAO_HABILITADA'])
  })
})
