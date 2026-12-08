import { describe, expect, it } from 'vitest'
import { SHIFT_CLOSE, SHIFT_OPEN, everyDay, makeContext, makeEmployee, off, work } from '../scheduling/fixtures'
import type { Peak } from '../scheduling/types'
import { computePeaks, peakMissing, peakProblem, peaksOn } from './peaks'
import { validateSchedule } from './validateSchedule'

const MON = '2026-03-02'
const DAY = { rangeStart: MON, rangeEnd: MON }
const peak = (over: Partial<Peak> = {}): Peak => ({ departmentId: 'peixaria', weekday: 0, date: null, start: 600, end: 840, minCount: 2, ...over })
const ctx = (peaks: Peak[]) => makeContext({ employees: [makeEmployee('a'), makeEmployee('b'), makeEmployee('c', { departmentId: 'caixa' })], peaks })

describe('horário de pico', () => {
  it('conta só quem está de turno a janela inteira', () => {
    const entries = [work('a', MON, SHIFT_OPEN), work('b', MON, SHIFT_CLOSE)] // 07:00–16:24 e 09:36–19:00
    expect(computePeaks(ctx([peak()]), entries, DAY)[0]).toMatchObject({ required: 2, assigned: 2 })
    expect(computePeaks(ctx([peak({ start: 840, end: 1080 })]), entries, DAY)[0]).toMatchObject({ required: 2, assigned: 1 }) // 14h–18h
  })

  it('não conta folga nem outro setor', () => {
    expect(computePeaks(ctx([peak()]), [work('a', MON), off('b', MON), work('c', MON)], DAY)[0]?.assigned).toBe(1)
  })

  it('o horário manual da célula vale mais que o do turno', () => {
    expect(computePeaks(ctx([peak()]), [{ ...work('a', MON), start: 720 }], DAY)[0]?.assigned).toBe(0)
  })

  it('a data específica substitui o pico recorrente do mesmo setor', () => {
    const special = peak({ weekday: null, date: MON, minCount: 5 })
    expect(peaksOn([peak(), special, peak({ departmentId: 'caixa' })], MON).map((p) => p.minCount)).toEqual([5, 2])
    expect(peaksOn([peak(), special], '2026-03-09')).toEqual([peak()])
  })

  it('falta de pico entra na validação; sem picos é zero', () => {
    const r = validateSchedule(ctx([peak()]), [work('a', MON)], { rangeStart: MON, rangeEnd: '2026-03-08' })
    expect(peakMissing(r.peaks)).toBe(1)
    expect(peakMissing(validateSchedule(ctx([]), [work('a', MON)], DAY).peaks)).toBe(0)
  })
})

describe('problemas no cadastro do pico', () => {
  const shifts = [SHIFT_OPEN, SHIFT_CLOSE]
  const open = { shifts, storeHours: [{ weekday: 0, isOpen: true, close: 1140 }, { weekday: 6, isOpen: false, close: null }] }
  it('aceita um pico possível', () => expect(peakProblem(peak(), open)).toBeNull())
  it.each([
    ['janela invertida', peak({ start: 840, end: 600 }), 'error'],
    ['mínimo zero', peak({ minCount: 0 }), 'error'],
    ['sem dia nem data', peak({ weekday: null }), 'error'],
    ['sem setor', peak({ departmentId: '' }), 'error'],
    ['loja fechada no dia', peak({ weekday: 6 }), 'error'],
    ['data em que a loja fecha', peak({ weekday: null, date: '2026-03-08' }), 'error'],
    ['depois do fechamento', peak({ start: 1080, end: 1200 }), 'error'],
    ['nenhum turno cobre a janela', peak({ start: 480, end: 1080 }), 'warn'],
  ] as const)('%s', (_n, p, level) => expect(peakProblem(p, open)?.level).toBe(level))
})

describe('dia em que a loja fecha', () => {
  const SUN = '2026-03-08'
  const week = { rangeStart: MON, rangeEnd: SUN }
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, isOpen: weekday !== 6, close: weekday === 6 ? null : 1170 }))
  const closedCtx = makeContext({
    employees: [makeEmployee('a')],
    coverages: everyDay(SHIFT_OPEN.id, 1),
    peaks: [peak({ weekday: 6 })],
    storeHours: hours,
  })

  it('cobertura e pico do dia fechado não viram falta e geram um aviso', () => {
    const r = validateSchedule(closedCtx, [], week)
    expect(r.deficits.some((d) => d.date === SUN)).toBe(false)
    expect(r.coverage.some((c) => c.date === SUN)).toBe(false)
    expect(r.peaks).toEqual([])
    expect(r.deficits.some((d) => d.date === MON)).toBe(true) // dia aberto continua contando
    const w = r.warnings.filter((x) => x.code === 'COBERTURA_DIA_FECHADO')
    expect(w).toHaveLength(1)
    expect(w[0]?.message).toContain('Domingo')
  })

  it('sem horário cadastrado, nada muda', () => {
    const r = validateSchedule({ ...closedCtx, storeHours: [] }, [], week)
    expect(r.deficits.some((d) => d.date === SUN)).toBe(true)
    expect(r.warnings.some((x) => x.code === 'COBERTURA_DIA_FECHADO')).toBe(false)
  })
})
