import { describe, expect, it } from 'vitest'
import { cellLabel, statusUpper } from './labels'
import { SHIFT_OPEN, off, work } from './fixtures'

describe('rótulos (TEST-025)', () => {
  it('rotula cada tipo de célula em texto (não depende de cor)', () => {
    expect(cellLabel(work('a', '2026-03-02', SHIFT_OPEN))).toBe('07:00–16:24')
    expect(cellLabel(off('a', '2026-03-04'))).toBe('Folga')
    expect(cellLabel({ employeeId: 'a', date: '2026-03-05', kind: 'ferias' })).toBe('Férias')
    expect(cellLabel({ employeeId: 'a', date: '2026-03-06', kind: 'afastamento' })).toBe('Afastamento')
    expect(cellLabel({ employeeId: 'a', date: '2026-03-07', kind: 'indisponivel' })).toBe('Indisponível')
    expect(cellLabel(undefined)).toBe('—')
  })

  it('situação em maiúsculas para documentos', () => {
    expect(statusUpper('rascunho')).toBe('RASCUNHO')
    expect(statusUpper('em_revisao')).toBe('EM REVISÃO')
    expect(statusUpper('substituida')).toBe('SUBSTITUÍDA')
  })
})
