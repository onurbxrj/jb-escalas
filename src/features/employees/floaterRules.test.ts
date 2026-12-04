import { describe, expect, it } from 'vitest'
import { cleanFloater, floaterWarnings } from './floaterRules'

const cfg = (fixed: [number, string][], storeIds = ['vk']) => ({ storeIds, fixed: fixed.map(([weekday, storeId]) => ({ weekday, storeId })), roles: [] })

describe('cadastro do folguista', () => {
  it('avisa dias fixos demais (5x2) e semana sem dia livre', () => {
    expect(floaterWarnings(cfg([[0, 'vk'], [1, 'vk']]), [])).toEqual([])
    const six = cfg([[0, 'vk'], [1, 'vk'], [2, 'jb'], [3, 'jb'], [4, 'vk'], [5, 'vk']])
    expect(floaterWarnings(six, [])).toContain('Há 6 dias fixos, mas a semana 5x2 tem só 5 dias de trabalho.')
    // folga fixa no domingo + 6 fixos: nenhum dia livre para cobrir faltas
    expect(floaterWarnings(six, [6])).toContain('Nenhum dia livre: o gerador só usará os dias fixos.')
  })

  it('ao salvar, tira dia fixo de loja que deixou de ser coberta e repete funções só uma vez', () => {
    const c = { storeIds: ['vk'], fixed: [{ weekday: 0, storeId: 'vk' }, { weekday: 1, storeId: 'bangu' }, { weekday: 2, storeId: 'jb' }], roles: [{ departmentId: 'a', jobRoleId: 'b' }, { departmentId: 'a', jobRoleId: 'b' }] }
    expect(cleanFloater(c, 'jb')).toEqual({ storeIds: ['vk'], fixed: [{ weekday: 0, storeId: 'vk' }, { weekday: 2, storeId: 'jb' }], roles: [{ departmentId: 'a', jobRoleId: 'b' }] })
    // sem loja coberta não há dia fixo
    expect(cleanFloater({ ...c, storeIds: [] }, 'jb').fixed).toEqual([])
  })
})
