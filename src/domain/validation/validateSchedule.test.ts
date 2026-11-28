import { describe, expect, it } from 'vitest'
import { eachDay } from '../calculations/dates'
import {
  SHIFT_CLOSE,
  everyDay,
  makeContext,
  makeEmployee,
  makeRule,
  off,
  work,
} from '../scheduling/fixtures'
import type { Entry } from '../scheduling/types'
import { selectRule, validateSchedule } from './validateSchedule'

// Semana de 2026-03-02 (segunda) a 2026-03-08 (domingo)
const WEEK = eachDay('2026-03-02', '2026-03-08')
const RANGE = { rangeStart: '2026-03-02', rangeEnd: '2026-03-08' }

/** 5 dias de trabalho (seg-sex), sáb/dom folga. */
function mondayToFriday(id: string): Entry[] {
  return WEEK.map((d, i) => (i < 5 ? work(id, d) : off(id, d)))
}

function codes(r: ReturnType<typeof validateSchedule>) {
  return r.conflicts.map((c) => c.code)
}

describe('validateSchedule', () => {
  const emp = makeEmployee('a')

  it('escala 5x2 simples não tem conflitos', () => {
    const r = validateSchedule(makeContext({ employees: [emp] }), mondayToFriday('a'), RANGE)
    expect(r.conflicts).toEqual([])
    expect(r.hoursByEmployee['a']).toBe(5 * 504)
  })

  it('TEST-027: impede dupla alocação no mesmo dia', () => {
    const entries = [...mondayToFriday('a'), work('a', '2026-03-02', SHIFT_CLOSE)]
    const r = validateSchedule(makeContext({ employees: [emp] }), entries, RANGE)
    expect(codes(r)).toContain('DUPLICADO')
  })

  it('TEST-003: funcionário inativo não pode ser alocado', () => {
    const inactive = makeEmployee('a', { active: false })
    const r = validateSchedule(makeContext({ employees: [inactive] }), mondayToFriday('a'), RANGE)
    expect(codes(r)).toContain('INATIVO')
  })

  it('TEST-006: bloqueia horas semanais acima da jornada contratual (sem hora extra)', () => {
    const part = makeEmployee('a', { weeklyMinutes: 1200 }) // 20h
    const r = validateSchedule(makeContext({ employees: [part] }), mondayToFriday('a'), RANGE)
    expect(codes(r)).toContain('HORAS_SEMANA')
  })

  it('bloqueia mais de 5 dias de trabalho na semana', () => {
    const entries = WEEK.map((d, i) => (i < 6 ? work('a', d) : off('a', d)))
    const r = validateSchedule(makeContext({ employees: [emp] }), entries, RANGE)
    expect(codes(r)).toContain('DIAS_SEMANA')
  })

  it('TEST-007: respeita folga fixa', () => {
    const fixed = makeEmployee('a', { fixedDaysOff: [2] }) // quarta
    const r = validateSchedule(makeContext({ employees: [fixed] }), mondayToFriday('a'), RANGE)
    expect(r.conflicts.find((c) => c.code === 'FOLGA_FIXA')?.date).toBe('2026-03-04')
  })

  it.each(['ferias', 'afastamento', 'indisponivel'] as const)(
    'TEST-008/009/010: não aloca em %s',
    (kind) => {
      const ctx = makeContext({
        employees: [emp],
        absences: [{ employeeId: 'a', kind, startDate: '2026-03-03', endDate: '2026-03-04' }],
      })
      const r = validateSchedule(ctx, mondayToFriday('a'), RANGE)
      expect(r.conflicts.filter((c) => c.code === 'AUSENCIA').map((c) => c.date)).toEqual([
        '2026-03-03',
        '2026-03-04',
      ])
    },
  )

  it('TEST-011: descanso mínimo entre jornadas (regra de 13h torna fechamento -> abertura inválido)', () => {
    const rule = makeRule({ minRestBetweenShiftsMinutes: 13 * 60 })
    const entries = mondayToFriday('a').map((e) =>
      e.date === '2026-03-02' ? work('a', e.date, SHIFT_CLOSE) : e,
    )
    const r = validateSchedule(makeContext({ employees: [emp], rules: [rule] }), entries, RANGE)
    expect(r.conflicts.find((c) => c.code === 'DESCANSO')?.date).toBe('2026-03-03')
  })

  it('TEST-011: considera o último dia do histórico', () => {
    const rule = makeRule({ minRestBetweenShiftsMinutes: 13 * 60 })
    const ctx = makeContext({
      employees: [emp],
      rules: [rule],
      history: [work('a', '2026-03-01', SHIFT_CLOSE)],
    })
    const r = validateSchedule(ctx, mondayToFriday('a'), RANGE)
    expect(r.conflicts.find((c) => c.code === 'DESCANSO')?.date).toBe('2026-03-02')
  })

  it('TEST-021: dias consecutivos considerando a semana anterior (histórico)', () => {
    // histórico: trabalhou 24-02 a 01-03 (6 dias seguidos, limite 6); 02-03 seria o 7º
    const history = eachDay('2026-02-24', '2026-03-01').map((d) => work('a', d))
    const r = validateSchedule(
      makeContext({ employees: [emp], history }),
      mondayToFriday('a'),
      RANGE,
    )
    expect(r.conflicts.find((c) => c.code === 'CONSECUTIVOS')?.date).toBe('2026-03-02')
  })

  it('TEST-012: rodízio de domingos — 3 domingos seguidos trabalhados viola', () => {
    // domingos 22-02, 01-03 trabalhados no histórico; 08-03 trabalhado agora
    const history = [work('a', '2026-02-22'), work('a', '2026-03-01')]
    const entries = WEEK.map((d, i) => (i === 6 ? work('a', d) : i < 4 ? work('a', d) : off('a', d)))
    const r = validateSchedule(makeContext({ employees: [emp], history }), entries, RANGE)
    expect(r.conflicts.find((c) => c.code === 'DOMINGO')?.date).toBe('2026-03-08')
  })

  it('TEST-012: com um domingo de folga na janela não há violação', () => {
    const history = [work('a', '2026-02-22'), off('a', '2026-03-01')]
    const entries = WEEK.map((d, i) => (i === 6 || i < 4 ? work('a', d) : off('a', d)))
    const r = validateSchedule(makeContext({ employees: [emp], history }), entries, RANGE)
    expect(codes(r)).not.toContain('DOMINGO')
  })

  it('TEST-013: calcula déficit de cobertura mínima', () => {
    const ctx = makeContext({ employees: [emp], coverages: everyDay('abertura', 1) })
    const r = validateSchedule(ctx, mondayToFriday('a'), RANGE)
    // sábado e domingo sem ninguém
    expect(r.deficits.map((d) => d.date)).toEqual(['2026-03-07', '2026-03-08'])
    expect(r.deficits[0]).toMatchObject({ required: 1, assigned: 0, missing: 1 })
  })

  it('o mesmo funcionário não preenche posto geral e posto de função ao mesmo tempo', () => {
    const ctx = makeContext({
      employees: [emp],
      coverages: [
        { weekday: 0, departmentId: 'peixaria', jobRoleId: 'peixeiro', shiftId: 'abertura', minCount: 1 },
        { weekday: 0, departmentId: 'peixaria', jobRoleId: null, shiftId: 'abertura', minCount: 1 },
      ],
    })
    const r = validateSchedule(ctx, mondayToFriday('a'), RANGE)
    expect(r.deficits).toHaveLength(1)
    expect(r.deficits[0]?.jobRoleId).toBeNull()
  })

  it('TEST-015: turno de outra loja/inexistente é conflito; turno não permitido também', () => {
    const e1: Entry[] = mondayToFriday('a').map((e) =>
      e.date === '2026-03-02' ? { ...e, shiftId: 'fantasma' } : e,
    )
    const r1 = validateSchedule(makeContext({ employees: [emp] }), e1, RANGE)
    expect(codes(r1)).toContain('TURNO_INEXISTENTE')

    const restricted = makeEmployee('a', { allowedShiftIds: ['fechamento'] })
    const r2 = validateSchedule(makeContext({ employees: [restricted] }), mondayToFriday('a'), RANGE)
    expect(codes(r2)).toContain('TURNO_NAO_PERMITIDO')
  })

  it('TEST-016: edição manual é revalidada (jornada acima do máximo diário)', () => {
    const entries = mondayToFriday('a').map((e) =>
      e.date === '2026-03-02' ? { ...e, start: 6 * 60, end: 20 * 60 } : e,
    )
    const r = validateSchedule(makeContext({ employees: [emp] }), entries, RANGE)
    expect(codes(r)).toContain('HORAS_DIA')
  })

  it('exige folgas consecutivas quando a regra pede', () => {
    const rule = makeRule({ requireConsecutiveDaysOff: true })
    const entries = WEEK.map((d, i) => (i === 1 || i === 4 ? off('a', d) : work('a', d)))
    const r = validateSchedule(makeContext({ employees: [emp], rules: [rule] }), entries, RANGE)
    expect(codes(r)).toContain('FOLGAS_NAO_CONSECUTIVAS')
  })

  it('TEST-028: histórico ausente gera aviso, não erro', () => {
    const r = validateSchedule(makeContext({ employees: [emp] }), mondayToFriday('a'), RANGE)
    expect(r.warnings.map((w) => w.code)).toContain('HISTORICO_AUSENTE')
    expect(r.conflicts).toEqual([])
  })
})

describe('selectRule (TEST-024 vigência)', () => {
  const old = makeRule({ id: 'antiga', validFrom: '2020-01-01', validTo: '2026-02-28', weeklyMaxMinutes: 2640 })
  const nova = makeRule({ id: 'nova', validFrom: '2026-03-01', validTo: null, weeklyMaxMinutes: 2400 })

  it('usa a regra vigente na data', () => {
    expect(selectRule([old, nova], '2026-02-27', null)?.id).toBe('antiga')
    expect(selectRule([old, nova], '2026-03-05', null)?.id).toBe('nova')
  })

  it('regra própria do funcionário tem prioridade', () => {
    const own = makeRule({ id: 'propria', isDefault: false })
    expect(selectRule([old, nova, own], '2026-03-05', 'propria')?.id).toBe('propria')
  })

  it('sem regra vigente retorna undefined', () => {
    expect(selectRule([old], '2026-03-05', null)).toBeUndefined()
  })

  it('a validação usa a regra da data da semana', () => {
    const emp = makeEmployee('a')
    const r = validateSchedule(
      makeContext({ employees: [emp], rules: [old, nova] }),
      mondayToFriday('a'), // 2520 min > 2400
      RANGE,
    )
    expect(r.conflicts.map((c) => c.code)).toContain('HORAS_SEMANA')
  })
})

describe('dias consecutivos herdados (auditoria)', () => {
  it('histórico que já passou do limite: trabalhar no 1º dia do período prolonga a sequência e é violação', () => {
    // regra mais rígida (5) e histórico com 6 dias seguidos (aprovado sob regra antiga)
    const rule = makeRule({ maxConsecutiveDays: 5 })
    const history = eachDay('2026-02-24', '2026-03-01').map((d) => work('a', d))
    const r = validateSchedule(
      makeContext({ employees: [makeEmployee('a')], rules: [rule], history }),
      mondayToFriday('a'),
      RANGE,
    )
    expect(r.conflicts.find((c) => c.code === 'CONSECUTIVOS')?.date).toBe('2026-03-02')
  })

  it('uma sequência longa no período é reportada uma vez (no dia que ultrapassa)', () => {
    const rule = makeRule({ maxConsecutiveDays: 3, workDays: 7, weeklyMaxMinutes: 6000 })
    const emp = makeEmployee('a', { weeklyMinutes: 6000 })
    const entries = WEEK.map((d) => work('a', d))
    const r = validateSchedule(makeContext({ employees: [emp], rules: [rule], history: [off('a', '2026-03-01')] }), entries, RANGE)
    expect(r.conflicts.filter((c) => c.code === 'CONSECUTIVOS').map((c) => c.date)).toEqual(['2026-03-05'])
  })
})
