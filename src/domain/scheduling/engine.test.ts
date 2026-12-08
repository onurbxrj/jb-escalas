import { describe, expect, it } from 'vitest'
import { addDays, eachDay, isSunday, weekdayMon0 } from '../calculations/dates'
import { validateSchedule } from '../validation/validateSchedule'
import { generateSchedule } from './engine'
import {
  SHIFT_CLOSE,
  SHIFT_MID,
  SHIFT_OPEN,
  everyDay,
  makeContext,
  makeEmployee,
  makeRule,
  makeShift,
  makeTeam,
  work,
} from './fixtures'
import type { Entry, GenerationInput, Peak } from './types'

const base = (over: Partial<GenerationInput> = {}): GenerationInput => ({
  ...makeContext(),
  periodStart: '2026-03-02',
  periodEnd: '2026-03-08',
  ...over,
})

const worked = (entries: Entry[], id: string) =>
  entries.filter((e) => e.employeeId === id && e.kind === 'trabalho')

describe('generateSchedule', () => {
  it('TEST-005: gera 5x2 viável, sem conflitos nem déficit', () => {
    const r = generateSchedule(base({ employees: makeTeam(9), coverages: everyDay('abertura', 5) }))
    expect(r.status).toBe('viavel')
    expect(r.conflicts).toEqual([])
    expect(r.deficits).toEqual([])
    for (const e of makeTeam(9)) {
      expect(worked(r.entries, e.id)).toHaveLength(5)
    }
  })

  it('o resultado é validado pelo mesmo validador (fonte única)', () => {
    const input = base({ employees: makeTeam(9), coverages: everyDay('abertura', 5) })
    const r = generateSchedule(input)
    const v = validateSchedule(input, r.entries, { rangeStart: r.rangeStart, rangeEnd: r.rangeEnd })
    expect(v.conflicts).toEqual([])
    expect(v.deficits).toEqual([])
  })

  it('TEST-003: funcionário inativo não participa da escala', () => {
    const team = [...makeTeam(8), makeEmployee('inativo', { active: false })]
    const r = generateSchedule(base({ employees: team, coverages: everyDay('abertura', 3) }))
    expect(r.entries.some((e) => e.employeeId === 'inativo')).toBe(false)
  })

  it('TEST-006: respeita a jornada contratual (20h/semana = no máximo 2 turnos de 8h24)', () => {
    const team = [makeEmployee('parcial', { weeklyMinutes: 1200 })]
    const r = generateSchedule(base({ employees: team, coverages: everyDay('abertura', 1) }))
    expect(r.hoursByEmployee['parcial']).toBeLessThanOrEqual(1200)
    expect(r.conflicts).toEqual([])
    expect(worked(r.entries, 'parcial').length).toBeLessThanOrEqual(2)
  })

  it('TEST-007: respeita folgas fixas', () => {
    const team = makeTeam(9).map((e, i) => (i < 3 ? { ...e, fixedDaysOff: [5, 6] } : e))
    const r = generateSchedule(base({ employees: team, coverages: everyDay('abertura', 5) }))
    for (const id of ['f01', 'f02', 'f03']) {
      expect(worked(r.entries, id).map((e) => weekdayMon0(e.date))).not.toContain(5)
      expect(worked(r.entries, id).map((e) => weekdayMon0(e.date))).not.toContain(6)
    }
    expect(r.conflicts).toEqual([])
  })

  it.each([
    ['TEST-008', 'ferias'],
    ['TEST-009', 'afastamento'],
    ['TEST-010', 'indisponivel'],
  ] as const)('%s: não escala durante %s e registra o motivo', (_t, kind) => {
    const r = generateSchedule(
      base({
        employees: makeTeam(9),
        coverages: everyDay('abertura', 4),
        absences: [{ employeeId: 'f01', kind, startDate: '2026-03-03', endDate: '2026-03-05' }],
      }),
    )
    const mine = r.entries.filter((e) => e.employeeId === 'f01')
    for (const d of ['2026-03-03', '2026-03-04', '2026-03-05']) {
      expect(mine.find((e) => e.date === d)?.kind).toBe(kind)
    }
    expect(r.conflicts).toEqual([])
  })

  it('TEST-011: respeita o descanso entre jornadas mesmo com turnos variados', () => {
    const rule = makeRule({ minRestBetweenShiftsMinutes: 13 * 60 })
    const input = base({
      employees: makeTeam(9),
      rules: [rule],
      coverages: [...everyDay('abertura', 3), ...everyDay('fechamento', 2)],
    })
    const r = generateSchedule(input)
    expect(r.conflicts.filter((c) => c.code === 'DESCANSO')).toEqual([])
  })

  it('TEST-012: rodízio de domingos em 4 semanas (nunca 3 domingos seguidos)', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(9),
        coverages: everyDay('abertura', 5),
        periodStart: '2026-03-02',
        periodEnd: '2026-03-29',
      }),
    )
    expect(r.conflicts.filter((c) => c.code === 'DOMINGO')).toEqual([])
    const sundays = eachDay(r.rangeStart, r.rangeEnd).filter(isSunday)
    for (const e of makeTeam(9)) {
      const flags = sundays.map((d) => worked(r.entries, e.id).some((x) => x.date === d))
      for (let i = 0; i + 2 < flags.length; i++) {
        expect(flags[i] && flags[i + 1] && flags[i + 2]).toBe(false)
      }
    }
  })

  it('TEST-014: equipe insuficiente é inviabilidade comprovada, com diagnóstico', () => {
    const r = generateSchedule(base({ employees: makeTeam(3), coverages: everyDay('abertura', 4) }))
    expect(r.status).toBe('inviavel_comprovado')
    expect(r.deficits.length).toBeGreaterThan(0)
    expect(r.diagnostics.join(' ')).toMatch(/Faltam funcionários/)
  })

  it('TEST-015: ninguém elegível para o turno de fechamento', () => {
    const team = makeTeam(9, { allowedShiftIds: ['abertura', 'intermediario'] })
    const r = generateSchedule(base({ employees: team, coverages: everyDay('fechamento', 1) }))
    expect(r.status).toBe('inviavel_comprovado')
    expect(r.diagnostics.join(' ')).toMatch(/elegíveis/)
  })

  it('config inválida: cobertura que cita turno inexistente', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(5),
        coverages: [{ weekday: 0, departmentId: 'peixaria', jobRoleId: null, shiftId: 'nao-existe', minCount: 1 }],
      }),
    )
    expect(r.status).toBe('config_invalida')
    expect(r.entries).toEqual([])
  })

  it('config inválida: sem regra trabalhista vigente', () => {
    const r = generateSchedule(base({ employees: makeTeam(5), rules: [] }))
    expect(r.status).toBe('config_invalida')
  })

  it('TEST-021/022: semanas e meses — período atravessa virada de mês sem conflitos', () => {
    const input = base({
      employees: makeTeam(9),
      coverages: everyDay('abertura', 5),
      periodStart: '2026-03-25',
      periodEnd: '2026-04-10',
    })
    const r = generateSchedule(input)
    expect(r.rangeStart).toBe('2026-03-23')
    expect(r.rangeEnd).toBe('2026-04-12')
    expect(r.conflicts).toEqual([])
    expect(r.status).toBe('viavel')
  })

  it('TEST-021: usa o histórico — quem fechou 6 dias seguidos folga na segunda', () => {
    const history = eachDay('2026-02-24', '2026-03-01').map((d) => work('f01', d, SHIFT_OPEN))
    const r = generateSchedule(
      base({ employees: makeTeam(9), coverages: everyDay('abertura', 4), history }),
    )
    const mon = r.entries.find((e) => e.employeeId === 'f01' && e.date === '2026-03-02')
    expect(mon?.kind).toBe('folga')
    expect(r.conflicts).toEqual([])
  })

  it('TEST-026: entradas idênticas produzem resultado idêntico', () => {
    const input = base({
      employees: makeTeam(9),
      coverages: [...everyDay('abertura', 3), ...everyDay('fechamento', 2)],
    })
    expect(generateSchedule(input)).toEqual(generateSchedule(structuredClone(input)))
  })

  it('TEST-028: sem escala anterior gera aviso e continua', () => {
    const r = generateSchedule(base({ employees: makeTeam(9), coverages: everyDay('abertura', 3) }))
    expect(r.warnings.map((w) => w.code)).toContain('HISTORICO_AUSENTE')
    expect(r.status).toBe('viavel')
  })

  it('TEST-029: limite de busca esgotado nunca afirma inviabilidade; com busca suficiente a mesma entrada resolve', () => {
    // 9 pessoas, 5 por dia (45 >= 35): existe solução, mas só a busca local a encontra
    const input = base({
      employees: makeTeam(9),
      coverages: [...everyDay('abertura', 2), ...everyDay('intermediario', 2), ...everyDay('fechamento', 1)],
      periodStart: '2026-03-02',
      periodEnd: '2026-03-29',
    })
    const limited = generateSchedule({ ...input, maxIterations: 0 })
    expect(limited.status).toBe('nao_encontrada_no_limite')
    expect(limited.iterations).toBe(0)
    expect(limited.deficits.length).toBeGreaterThan(0)
    expect(limited.conflicts).toEqual([]) // nunca viola regra obrigatória, só deixa de cobrir
    expect(limited.diagnostics.join(' ')).toMatch(/não prova que a solução não exista/)

    const full = generateSchedule(input)
    expect(full.status).toBe('viavel')
    expect(full.deficits).toEqual([])
  })

  it('rodízio de domingos com margem pequena: 10 pessoas, 6 por dia, 4 semanas', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(10),
        coverages: [...everyDay('abertura', 2), ...everyDay('intermediario', 2), ...everyDay('fechamento', 2)],
        periodStart: '2026-03-02',
        periodEnd: '2026-03-29',
      }),
    )
    expect(r.conflicts).toEqual([])
    expect(r.status).toBe('viavel')
  })

  it('não gera hora extra: nenhum funcionário excede a jornada', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(6),
        coverages: [...everyDay('abertura', 3), ...everyDay('fechamento', 2)],
      }),
    )
    for (const e of makeTeam(6)) {
      expect(r.hoursByEmployee[e.id] ?? 0).toBeLessThanOrEqual(2640)
    }
    expect(r.conflicts).toEqual([])
    void SHIFT_MID
    void SHIFT_CLOSE
  })
})

describe('robustez do motor (auditoria)', () => {
  it('regra que perde a vigência no meio do período não derruba o motor: configuração inválida com mensagem', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(5),
        coverages: everyDay('abertura', 2),
        rules: [makeRule({ validTo: '2026-03-08' })],
        periodStart: '2026-03-02',
        periodEnd: '2026-03-15',
      }),
    )
    expect(r.status).toBe('config_invalida')
    expect(r.diagnostics.join(' ')).toMatch(/regra trabalhista vigente/)
  })

  it('cobertura que cita turno inativo/inexistente é explicada', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(5),
        coverages: [{ weekday: 0, departmentId: 'peixaria', jobRoleId: null, shiftId: 'sumiu', minCount: 1 }],
      }),
    )
    expect(r.diagnostics.join(' ')).toMatch(/inativo ou inexistente/)
  })
})

describe('auditoria direcionada do motor', () => {
  const sundays = (r: ReturnType<typeof generateSchedule>, id: string) =>
    eachDay(r.rangeStart, r.rangeEnd).filter(isSunday).map((d) => worked(r.entries, id).some((x) => x.date === d))

  it('domingos em 8 semanas: nunca 3 seguidos e distribuição equilibrada (diferença ≤ 2)', () => {
    const team = makeTeam(10)
    const r = generateSchedule(base({ employees: team, coverages: everyDay('abertura', 5), periodStart: '2026-03-02', periodEnd: '2026-04-26' }))
    expect(r.status).toBe('viavel')
    const counts = team.map((e) => sundays(r, e.id).filter(Boolean).length)
    for (const e of team) {
      const f = sundays(r, e.id)
      for (let i = 0; i + 2 < f.length; i++) expect(f[i] && f[i + 1] && f[i + 2]).toBe(false)
    }
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2)
  })

  it('férias atravessando a virada de semana: dias de férias marcados, restante respeita 5x2', () => {
    const r = generateSchedule(
      base({
        employees: makeTeam(9),
        coverages: everyDay('abertura', 4),
        periodStart: '2026-03-02',
        periodEnd: '2026-03-15',
        absences: [{ employeeId: 'f01', kind: 'ferias', startDate: '2026-03-06', endDate: '2026-03-10' }],
      }),
    )
    const mine = r.entries.filter((e) => e.employeeId === 'f01')
    for (const d of eachDay('2026-03-06', '2026-03-10')) expect(mine.find((e) => e.date === d)?.kind).toBe('ferias')
    expect(worked(r.entries, 'f01').filter((e) => e.date <= '2026-03-08').length).toBeLessThanOrEqual(4) // seg–qui
    expect(r.conflicts).toEqual([])
    expect(r.status).toBe('viavel')
  })

  it('jornada parcial de 30h: no máximo 3 turnos de 8h24 por semana, em todas as semanas', () => {
    const team = [...makeTeam(8), makeEmployee('parcial', { weeklyMinutes: 1800 })]
    const r = generateSchedule(base({ employees: team, coverages: everyDay('abertura', 5), periodStart: '2026-03-02', periodEnd: '2026-03-22' }))
    for (const ws of ['2026-03-02', '2026-03-09', '2026-03-16']) {
      const wk = worked(r.entries, 'parcial').filter((e) => e.date >= ws && e.date <= addDays(ws, 6))
      expect(wk.length).toBeLessThanOrEqual(3)
    }
    expect(r.conflicts).toEqual([])
  })

  it('insuficiência em um setor não sacrifica o outro: caixa inviável, peixaria coberta', () => {
    const team = [...makeTeam(8), makeEmployee('cx1', { departmentId: 'caixa', jobRoleId: 'caixa' })]
    const r = generateSchedule(base({ employees: team, coverages: [...everyDay('abertura', 4), ...everyDay('abertura', 2, 'caixa')] }))
    expect(r.status).toBe('inviavel_comprovado')
    expect(r.deficits.every((d) => d.departmentId === 'caixa')).toBe(true)
    expect(r.deficits.reduce((s, d) => s + d.missing, 0)).toBe(14 - 5) // 2/dia × 7 − 5 dias da única pessoa
    expect(r.diagnostics.join(' ')).toMatch(/Faltam funcionários/)
  })

  it('folgas fixas no fim de semana para metade da equipe: sábado/domingo cobertos pela outra metade sem violar o rodízio', () => {
    const team = makeTeam(10).map((e, i) => (i < 5 ? { ...e, fixedDaysOff: [5, 6] } : e))
    const r = generateSchedule(base({ employees: team, coverages: [...[0, 1, 2, 3, 4].map((weekday) => ({ weekday, departmentId: 'peixaria', jobRoleId: null, shiftId: 'abertura', minCount: 5 })), { weekday: 5, departmentId: 'peixaria', jobRoleId: null, shiftId: 'abertura', minCount: 3 }, { weekday: 6, departmentId: 'peixaria', jobRoleId: null, shiftId: 'abertura', minCount: 3 }], periodStart: '2026-03-02', periodEnd: '2026-03-29' }))
    expect(r.conflicts).toEqual([])
    for (const e of team.slice(0, 5)) expect(worked(r.entries, e.id).some((x) => [5, 6].includes(weekdayMon0(x.date)))).toBe(false)
    expect(r.status).toBe('viavel')
  })

  it('troca de regra no meio do período (vigência): a semana nova respeita o novo teto semanal', () => {
    const old = makeRule({ id: 'antiga', validTo: '2026-03-08' })
    const nova = makeRule({ id: 'nova', validFrom: '2026-03-09', weeklyMaxMinutes: 2100 }) // 4 turnos de 8h24 = 2016
    const r = generateSchedule(base({ employees: makeTeam(9), rules: [old, nova], coverages: everyDay('abertura', 4), periodStart: '2026-03-02', periodEnd: '2026-03-15' }))
    expect(r.conflicts).toEqual([])
    for (const e of makeTeam(9)) {
      expect(worked(r.entries, e.id).filter((x) => x.date >= '2026-03-09').length).toBeLessThanOrEqual(4)
    }
  })

  it('descanso de 11h com turno tardio (12h–21h): nunca abre às 07h no dia seguinte', () => {
    const tarde = makeShift('tarde', '12:00', '21:00')
    const r = generateSchedule(base({ employees: makeTeam(10), shifts: [SHIFT_OPEN, tarde], coverages: [...everyDay('abertura', 3), ...everyDay('tarde', 3)], periodStart: '2026-03-02', periodEnd: '2026-03-15' }))
    const byEmpDate = new Map(r.entries.map((e) => [`${e.employeeId}|${e.date}`, e]))
    let lateShifts = 0
    for (const e of r.entries) {
      if (e.kind !== 'trabalho' || e.shiftId !== 'tarde') continue
      lateShifts++
      const nxt = byEmpDate.get(`${e.employeeId}|${addDays(e.date, 1)}`)
      expect(nxt?.kind === 'trabalho' && nxt.shiftId === 'abertura').toBe(false)
    }
    expect(lateShifts).toBeGreaterThan(0) // o cenário de fato exercita a transição tarde → dia seguinte
    expect(r.conflicts).toEqual([])
  })
})

describe('horário da loja, turnos descartados e domingos (caso VK)', () => {
  const P1 = makeShift('1º PERIODO', '07:00', '16:24', 60)
  const P2 = makeShift('2º PERIODO', '10:00', '20:45', 141)
  const DOM = makeShift('DOMINGO', '07:00', '13:45', 60)
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, isOpen: true, close: weekday === 6 ? 825 : 1245 }))
  const vk = (id: string, off: number, shift: string) =>
    makeEmployee(id, { weeklyMinutes: 2520, fixedDaysOff: [off], defaultShiftId: shift })
  const team = [vk('a', 1, P1.id), vk('b', 0, P1.id), vk('c', 3, P2.id)]
  const need = (weekdays: number[], shiftId: string) =>
    weekdays.map((weekday) => ({ weekday, departmentId: 'peixaria', jobRoleId: null, shiftId, minCount: 1 }))
  const weekdays = [0, 1, 2, 3, 4, 5]
  const base = {
    employees: team,
    shifts: [P1, P2, DOM],
    rules: [makeRule({ weeklyMaxMinutes: 2520 })],
    absences: [],
    coverages: [...need(weekdays, P1.id), ...need(weekdays, P2.id), ...need([6], DOM.id)],
    history: [],
    storeHours: hours,
    periodStart: '2026-12-07',
    periodEnd: '2026-12-13',
  }
  const codes = (r: { warnings: { code: string }[] }) => r.warnings.map((w) => w.code)

  it('avisa qual turno foi descartado pela regra e por quê', () => {
    const r = generateSchedule({ ...base, coverages: [], rules: [makeRule({ weeklyMaxMinutes: 2520, minBreakMinutes: 120 })] })
    const w = r.warnings.filter((x) => x.code === 'TURNO_DESCARTADO').map((x) => x.message)
    expect(w).toHaveLength(2)
    expect(w[0]).toContain('1º PERIODO')
    expect(w[0]).toContain('intervalo de 60 min')
    expect(w[0]).toContain('120 min')
  })

  it('avisa quando a loja abre num dia sem cobertura e quando ninguém foi escalado', () => {
    const r = generateSchedule({ ...base, coverages: base.coverages.filter((c) => c.weekday !== 6) })
    expect(r.entries.some((e) => e.date === '2026-12-13' && e.kind === 'trabalho')).toBe(false)
    expect(r.warnings.find((w) => w.code === 'DIA_SEM_COBERTURA')?.message).toContain('Domingo')
    expect(r.warnings.find((w) => w.code === 'LOJA_SEM_EQUIPE')?.date).toBe('2026-12-13')
  })

  it('dia em que a loja fecha não gera aviso', () => {
    const closed = hours.map((h) => (h.weekday === 6 ? { ...h, isOpen: false } : h))
    const r = generateSchedule({ ...base, storeHours: closed, coverages: base.coverages.filter((c) => c.weekday !== 6) })
    expect(codes(r)).not.toContain('DIA_SEM_COBERTURA')
    expect(codes(r)).not.toContain('LOJA_SEM_EQUIPE')
  })

  it('cobertura e pico cadastrados em dia fechado são ignorados, com aviso', () => {
    const closed = hours.map((h) => (h.weekday === 6 ? { ...h, isOpen: false, close: null } : h))
    const sundayPeak = { departmentId: 'peixaria', weekday: 6, date: null, start: 600, end: 780, minCount: 2 }
    const r = generateSchedule({ ...base, storeHours: closed, peaks: [sundayPeak] })
    expect(r.entries.some((e) => e.date === '2026-12-13' && e.kind === 'trabalho')).toBe(false)
    expect(r.deficits.filter((d) => d.date === '2026-12-13')).toEqual([])
    expect(r.peaks.filter((p) => p.date === '2026-12-13')).toEqual([])
    const w = r.warnings.filter((x) => x.code === 'COBERTURA_DIA_FECHADO')
    expect(w).toHaveLength(1)
    expect(w[0]?.message).toContain('Domingo')
    expect(r.status).toBe('viavel')
  })

  it('não escolhe por conta própria turno que termina depois do fechamento', () => {
    // quarta a loja fecha 13:45 e não há turno que caiba: ninguém é escalado nesse dia
    const early = hours.map((h) => (h.weekday === 2 ? { ...h, close: 825 } : h))
    const r = generateSchedule({ ...base, shifts: [P1, P2], storeHours: early, coverages: [] })
    expect(r.entries.some((e) => e.date === '2026-12-09' && e.kind === 'trabalho')).toBe(false)
  })

  it('usa o turno além do fechamento só quando a cobertura pede, com aviso', () => {
    const r = generateSchedule({ ...base, shifts: [P1, P2], coverages: need([6], P1.id) })
    expect(r.status).toBe('viavel')
    const w = r.warnings.find((x) => x.code === 'FORA_DO_HORARIO')
    expect(w?.date).toBe('2026-12-13')
    expect(w?.message).toContain('1º PERIODO')
  })

  it('divide os domingos: todos trabalham e ninguém repete em semanas seguidas', () => {
    const r = generateSchedule({ ...base, periodEnd: '2027-01-03' })
    expect(r.status).toBe('viavel')
    const sundays = ['2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03'].map((d) =>
      r.entries.filter((e) => e.date === d && e.kind === 'trabalho').map((e) => e.employeeId),
    )
    expect(sundays.map((l) => l.length)).toEqual([1, 1, 1, 1]) // ninguém além do necessário
    expect(new Set(sundays.flat()).size).toBe(3)
    for (let i = 1; i < sundays.length; i++) expect(sundays[i]).not.toEqual(sundays[i - 1])
  })
})

describe('horários de pico no gerador', () => {
  const peak = (over: Partial<Peak> = {}): Peak => ({ departmentId: 'peixaria', weekday: 5, date: null, start: 600, end: 840, minCount: 3, ...over })
  const saturday = (entries: Entry[]) => entries.filter((e) => e.date === '2026-03-07' && e.kind === 'trabalho')

  it('põe a equipe pedida no sábado, em turno que cobre a janela', () => {
    const r = generateSchedule(base({ employees: makeTeam(4), coverages: everyDay('abertura', 1), peaks: [peak()] }))
    expect(r.status).toBe('viavel')
    expect(saturday(r.entries).filter((e) => (e.start ?? 0) <= 600 && (e.end ?? 0) >= 840).length).toBeGreaterThanOrEqual(3)
    expect(r.peaks.every((c) => c.assigned >= c.required)).toBe(true)
  })

  it('escolhe o turno que cobre a janela da tarde', () => {
    const r = generateSchedule(base({ employees: makeTeam(3), peaks: [peak({ start: 1020, end: 1140, minCount: 2 })] }))
    expect(r.status).toBe('viavel')
    expect(saturday(r.entries).filter((e) => e.shiftId === 'fechamento').length).toBeGreaterThanOrEqual(2)
  })

  it('sem gente no setor: inviável comprovado, com a conta', () => {
    const r = generateSchedule(base({ employees: makeTeam(2), peaks: [peak({ minCount: 5 })] }))
    expect(r.status).toBe('inviavel_comprovado')
    expect(r.diagnostics.join(' ')).toMatch(/pico.*necessário 5.*disponíveis 2/i)
    expect(r.conflicts).toEqual([])
  })

  it('não quebra folga fixa para atender o pico', () => {
    const r = generateSchedule(base({ employees: makeTeam(3, { fixedDaysOff: [5] }), peaks: [peak({ minCount: 1 })] }))
    expect(saturday(r.entries)).toEqual([])
    expect(r.status).toBe('inviavel_comprovado')
  })

  it('lista vazia de picos não muda nada', () => {
    const input = base({ employees: makeTeam(6), coverages: everyDay('abertura', 2) })
    expect(generateSchedule({ ...input, peaks: [] }).entries).toEqual(generateSchedule(input).entries)
  })
})
