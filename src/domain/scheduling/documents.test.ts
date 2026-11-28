import { describe, expect, it } from 'vitest'
import { buildPrintModel, buildWhatsAppSummary, cellLabel } from './documents'
import { SHIFT_CLOSE, SHIFT_OPEN, off, work } from './fixtures'
import type { Entry } from './types'

const entries: Entry[] = [
  work('a', '2026-03-02', SHIFT_OPEN),
  work('a', '2026-03-03', SHIFT_CLOSE),
  off('a', '2026-03-04'),
  { employeeId: 'a', date: '2026-03-05', kind: 'ferias' },
  { employeeId: 'a', date: '2026-03-06', kind: 'afastamento' },
  { employeeId: 'a', date: '2026-03-07', kind: 'indisponivel' },
  off('a', '2026-03-08'),
]

const base = {
  company: 'Grupo JB Pescados',
  storeName: 'Peixaria JB de Bangu',
  periodStart: '2026-03-02',
  periodEnd: '2026-03-08',
  version: 2,
  issuedAt: '2026-03-01',
  approvedBy: 'Administrador',
  employees: [{ id: 'a', name: 'Ana Souza', department: 'Peixaria' }],
  entries,
}

describe('documentos (TEST-025)', () => {
  it('rotula cada tipo de célula em texto (não depende de cor)', () => {
    expect(cellLabel(entries[0] as Entry)).toBe('07:00–16:24')
    expect(cellLabel(entries[2] as Entry)).toBe('Folga')
    expect(cellLabel(entries[3] as Entry)).toBe('Férias')
    expect(cellLabel(entries[4] as Entry)).toBe('Afastamento')
    expect(cellLabel(entries[5] as Entry)).toBe('Indisponível')
  })

  it('o documento traz empresa, loja, período, versão, emissão, aprovador e legenda', () => {
    const m = buildPrintModel(base)
    expect(m.title).toContain('Grupo JB Pescados')
    expect(m.storeName).toBe('Peixaria JB de Bangu')
    expect(m.periodLabel).toBe('02/03/2026 a 08/03/2026')
    expect(m.versionLabel).toBe('Versão 2')
    expect(m.issuedLabel).toBe('01/03/2026')
    expect(m.approvedByLabel).toBe('Aprovada por: Administrador')
    expect(m.legend.map((l) => l.label)).toEqual(['Trabalho', 'Folga', 'Férias', 'Afastamento', 'Indisponível'])
    expect(m.days.map((d) => d.weekday)).toEqual(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'])
  })

  it('linhas por funcionário com horários e folgas, sem dados pessoais', () => {
    const m = buildPrintModel(base)
    expect(m.rows).toHaveLength(1)
    expect(m.rows[0]?.name).toBe('Ana Souza')
    expect(m.rows[0]?.cells[0]).toBe('07:00–16:24')
    expect(m.rows[0]?.cells[2]).toBe('Folga')
    expect(JSON.stringify(m)).not.toMatch(/telefone|matr[ií]cula|cpf/i)
  })

  it('escala não aprovada é marcada como rascunho no documento', () => {
    const m = buildPrintModel({ ...base, approvedBy: null })
    expect(m.approvedByLabel).toBe('Rascunho — sem aprovação')
  })

  it('resumo de WhatsApp lista cada funcionário por dia', () => {
    const t = buildWhatsAppSummary(base)
    expect(t).toContain('*Peixaria JB de Bangu*')
    expect(t).toContain('02/03 a 08/03')
    expect(t).toContain('Ana Souza')
    expect(t).toMatch(/Seg 07:00–16:24/)
    expect(t).toMatch(/Qua Folga/)
  })
})
