import { describe, expect, it } from 'vitest'
import { applyFloaters } from './floaters'
import type { FloaterContext } from './floaters'

// Wagner: origem JB, cobre VK, terça fixa na VK, Açougue/Balconista como função extra
const ctx = (over: Partial<FloaterContext> = {}): FloaterContext => ({
  floaters: [
    {
      id: 'w', full_name: 'Wagner', store_id: 'jb', department_id: 'peix', job_role_id: 'peixeiro', weekly_minutes: 2640,
      fixed_days_off: [], preferred_days_off: [], work_rule_id: null, status: 'ativo', default_shift_id: null,
      cover_store_ids: ['vk'], fixed: [{ weekday: 1, store_id: 'vk' }], roles: [{ department_id: 'acou', job_role_id: 'balc' }],
    },
  ],
  stores: [{ id: 'jb', name: 'JB' }, { id: 'vk', name: 'VK' }],
  schedules: [],
  entries: [],
  absences: [],
  ...over,
})
const RANGE = { start: '2026-12-07', end: '2026-12-13' }
const vkSchedule = { id: 's-vk', store_id: 'vk', period_start: '2026-12-07', period_end: '2026-12-13', status: 'rascunho', version: 1 }
const work = (date: string) => ({ schedule_id: 's-vk', employee_id: 'w', date, kind: 'trabalho', shift_id: 'x', start_minutes: 420, end_minutes: 900, break_minutes: 60, department_id: 'peix', job_role_id: 'peixeiro' })

describe('folguista: plano por loja a partir do floater_context', () => {
  it('na loja coberta: plano "coberta", fixo daqui, funções extras e nenhum trabalho externo sem escala na origem', () => {
    const r = applyFloaters(ctx(), 'vk', RANGE)
    expect(r.employees[0]).toMatchObject({
      id: 'w', name: 'Wagner', departmentId: 'peix', jobRoleId: 'peixeiro',
      floater: { here: 'coberta', fixedHere: [1], fixedElsewhere: [], completeWeeks: [] },
      roles: [{ departmentId: 'acou', jobRoleId: 'balc' }],
    })
    expect(r.external).toEqual([])
  })

  it('na origem: sem escala da VK a semana fica reservada e a VK aparece como pendente', () => {
    const r = applyFloaters(ctx(), 'jb', RANGE)
    expect(r.employees[0]?.floater).toMatchObject({ here: 'origem', fixedHere: [], fixedElsewhere: [1], completeWeeks: [], pendingStores: { '2026-12-07': ['VK'] } })
    // terça fixa na VK vira "Em outra loja" aqui
    expect(r.absences).toContainEqual({ employeeId: 'w', kind: 'outra_loja', startDate: '2026-12-08', endDate: '2026-12-08', note: 'VK' })
    expect(r.summaries[0]?.pendingStores).toEqual(['VK'])
  })

  it('na origem com a VK gerada: semana liberada, trabalho da VK vira external e "Em outra loja"', () => {
    const r = applyFloaters(ctx({ schedules: [vkSchedule], entries: [work('2026-12-08'), work('2026-12-10'), { ...work('2026-12-11'), kind: 'folga' }] }), 'jb', RANGE)
    expect(r.employees[0]?.floater?.completeWeeks).toEqual(['2026-12-07'])
    expect(r.external.map((e) => e.date)).toEqual(['2026-12-08', '2026-12-10'])
    expect(r.absences.filter((a) => a.kind === 'outra_loja').map((a) => a.startDate)).toEqual(['2026-12-08', '2026-12-10'])
  })

  it('usa só a escala que vale na semana (aprovada antes de rascunho)', () => {
    const approved = { ...vkSchedule, id: 's-ap', status: 'aprovada' }
    const r = applyFloaters(
      ctx({ schedules: [vkSchedule, approved], entries: [work('2026-12-09'), { ...work('2026-12-10'), schedule_id: 's-ap' }] }),
      'jb',
      RANGE,
    )
    expect(r.external.map((e) => e.date)).toEqual(['2026-12-10'])
  })

  it('de férias, o dia fixo em outra loja não vira "Em outra loja" (vale a férias)', () => {
    const vac = { absences: [{ employee_id: 'w', kind: 'ferias', start_date: '2026-12-07', end_date: '2026-12-20' }] }
    const three = ctx({ ...vac, stores: [...ctx().stores, { id: 'c', name: 'C' }] })
    three.floaters[0]!.cover_store_ids = ['vk', 'c']
    const r = applyFloaters(three, 'c', RANGE)
    expect(r.absences.filter((a) => a.kind === 'outra_loja')).toEqual([])
    expect(r.absences).toContainEqual({ employeeId: 'w', kind: 'ferias', startDate: '2026-12-07', endDate: '2026-12-20' })
  })

  it('férias do folguista chegam à loja coberta', () => {
    const r = applyFloaters(ctx({ absences: [{ employee_id: 'w', kind: 'ferias', start_date: '2026-12-07', end_date: '2026-12-20' }] }), 'vk', RANGE)
    expect(r.absences).toContainEqual({ employeeId: 'w', kind: 'ferias', startDate: '2026-12-07', endDate: '2026-12-20' })
  })
})
