import { describe, expect, it } from 'vitest'
import { buildDocument } from '../export/build'
import { baseOptions, makeDataset } from '../export/fixtures'
import { buildWhatsAppText } from '../export/whatsapp'
import { validateSchedule } from '../validation/validateSchedule'
import { generateSchedule } from './engine'
import { everyDay, makeContext, makeEmployee, work } from './fixtures'
import { cellLabel } from './labels'
import type { Entry } from './types'

const WEEK = { periodStart: '2026-03-02', periodEnd: '2026-03-08' }
const away = { employeeId: 'a', kind: 'outra_loja' as const, startDate: '2026-03-03', endDate: '2026-03-04', note: 'VK' }

describe('situação "Em outra loja"', () => {
  it('o gerador não escala a pessoa nesses dias e grava a loja na observação', () => {
    const r = generateSchedule({ ...makeContext({ employees: [makeEmployee('a')], coverages: everyDay('abertura', 1), absences: [away] }), ...WEEK })
    const day = (d: string) => r.entries.find((e) => e.date === d)
    expect(day('2026-03-03')).toMatchObject({ kind: 'outra_loja', note: 'VK' })
    expect(day('2026-03-04')?.kind).toBe('outra_loja')
  })

  it('trabalho lançado num dia em outra loja é conflito, com mensagem clara', () => {
    const ctx = makeContext({ employees: [makeEmployee('a')], absences: [away] })
    const r = validateSchedule(ctx, [work('a', '2026-03-03')], { rangeStart: '2026-03-02', rangeEnd: '2026-03-08' })
    const c = r.conflicts.find((x) => x.code === 'AUSENCIA')
    expect(c?.message).toMatch(/outra loja \(VK\)/)
  })

  it('rótulos, documento e WhatsApp mostram "Em outra loja"', () => {
    const e: Entry = { employeeId: 'a', date: '2026-12-08', kind: 'outra_loja', note: 'VK' }
    expect(cellLabel(e)).toBe('Em outra loja')
    const ds = makeDataset(2, '2026-12-07', '2026-12-13')
    const first = ds.employees[0]!.id
    ds.entries = ds.entries.map((x) => (x.employeeId === first && x.date === '2026-12-08' ? { ...x, kind: 'outra_loja', note: 'VK', start: undefined, end: undefined, shiftId: null } : x))
    const cells = buildDocument(ds, baseOptions('2026-12-07', '2026-12-13')).sections.flatMap((s) => s.tables).flatMap((t) => t.body.flat())
    expect(cells.find((c) => c.text === 'EM OUTRA LOJA')).toMatchObject({ sub: 'VK' })
    expect(buildWhatsAppText(ds, baseOptions('2026-12-07', '2026-12-13'))).toMatch(/Terça: EM OUTRA LOJA \(VK\)/)
  })
})
