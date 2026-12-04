import { describe, expect, it } from 'vitest'
import type { Database } from '../types/database'
import { snapshotsOf, toEntry } from './mappers'

type Row = Database['public']['Tables']['schedule_entries']['Row']
const row = (over: Partial<Row>): Row =>
  ({
    id: 'x', schedule_id: 's', employee_id: 'f', employee_name: 'Folguista', department_id: 'peixaria', job_role_id: 'peixeiro',
    date: '2026-03-02', kind: 'trabalho', shift_id: 'abertura', start_minutes: 420, end_minutes: 900, break_minutes: 60, note: null,
    ...over,
  }) as Row

describe('posto do dia nas entradas salvas', () => {
  const home = { department_id: 'peixaria', job_role_id: 'peixeiro' }

  it('lê o posto só quando difere do cadastro', () => {
    expect(toEntry(row({}), home).departmentId).toBeUndefined()
    expect(toEntry(row({ department_id: 'acougue', job_role_id: 'balconista' }), home)).toMatchObject({ departmentId: 'acougue', jobRoleId: 'balconista' })
    // sem cadastro conhecido (histórico), não inventa posto
    expect(toEntry(row({ department_id: 'acougue' })).departmentId).toBeUndefined()
  })

  it('a foto da pessoa usa o par mais frequente, não o último dia', () => {
    const rows = [row({ date: '2026-03-02' }), row({ date: '2026-03-03', kind: 'folga' }), row({ date: '2026-03-04', department_id: 'acougue', job_role_id: 'balconista' })]
    expect(snapshotsOf(rows).get('f')).toEqual({ name: 'Folguista', departmentId: 'peixaria', jobRoleId: 'peixeiro' })
  })
})
