import { describe, expect, it } from 'vitest'
import { eachDay } from '../calculations/dates'
import { buildDocument } from './build'
import { baseOptions, makeDataset } from './fixtures'
import { buildWhatsAppText } from './whatsapp'
import type { DocCell, DocTable } from './types'

const WEEK = ['2026-12-07', '2026-12-13'] as const // segunda a domingo
const txt = (c: DocCell) => c.text
const allBody = (tables: DocTable[]) => tables.flatMap((t) => t.body)
const dataRows = (t: DocTable) => t.body.filter((r) => r[0]?.kind !== 'group')

describe('modelo semanal', () => {
  const ds = makeDataset(6, ...WEEK)

  it('uma tabela por semana, 7 colunas de dia, domingo destacado, cabeçalho com data', () => {
    const doc = buildDocument(ds, baseOptions(...WEEK))
    const t = doc.sections.flatMap((s) => s.tables)
    expect(t).toHaveLength(1)
    const head = (t[0] as DocTable).head[0] as DocCell[]
    expect(head.map(txt)).toEqual(['Funcionário', 'SEG 07', 'TER 08', 'QUA 09', 'QUI 10', 'SEX 11', 'SÁB 12', 'DOM 13', 'Horas'])
    expect(head[7]?.emphasis).toBe('sunday')
  })

  it('período de 3 semanas gera 3 tabelas', () => {
    const doc = buildDocument(makeDataset(4, '2026-12-07', '2026-12-27'), baseOptions('2026-12-07', '2026-12-27'))
    expect(doc.sections.flatMap((s) => s.tables)).toHaveLength(3)
  })

  it('células: horário, FOLGA, FÉRIAS; intervalo só quando solicitado', () => {
    const noBrk = buildDocument(ds, baseOptions(...WEEK))
    const rows = dataRows(noBrk.sections[0]!.tables[0]!)
    const flat = rows.flatMap((r) => r.slice(1, 8))
    expect(flat.some((c) => c.text === '07:00–16:24' && c.kind === 'work')).toBe(true)
    expect(flat.some((c) => c.text === 'FOLGA' && c.kind === 'off')).toBe(true)
    expect(flat.every((c) => c.sub === undefined)).toBe(true)
    const withBrk = buildDocument(ds, baseOptions(...WEEK, { showBreaks: true }))
    const w = dataRows(withBrk.sections[0]!.tables[0]!).flatMap((r) => r.slice(1, 8))
    expect(w.find((c) => c.kind === 'work')?.sub).toBe('Int. 1h')
    const vac = makeDataset(12, ...WEEK)
    const d2 = buildDocument(vac, baseOptions(...WEEK))
    expect(allBody(d2.sections.flatMap((s) => s.tables)).flat().some((c) => c.text === 'FÉRIAS' && c.kind === 'vacation')).toBe(true)
  })

  it('função do dia do folguista aparece na célula (sem reagrupar a pessoa)', () => {
    const base = makeDataset(2, ...WEEK)
    const entries = base.entries.map((e) => (e.employeeId === 'e00' && e.kind === 'trabalho' ? { ...e, departmentId: 'd-acou', jobRoleId: 'r-balc' } : e))
    const ds2 = { ...base, entries, names: { ...base.names, role: { 'r-balc': 'Balconista' } } }
    const rows = dataRows(buildDocument(ds2, baseOptions(...WEEK)).sections[0]!.tables[0]!)
    const mine = rows.find((r) => r[0]?.text === 'Funcionário 01') as DocCell[]
    expect(mine.slice(1, 8).filter((c) => c.kind === 'work').every((c) => c.sub === 'Balconista')).toBe(true)
    const withBrk = dataRows(buildDocument(ds2, baseOptions(...WEEK, { showBreaks: true })).sections[0]!.tables[0]!)
    expect((withBrk.find((r) => r[0]?.text === 'Funcionário 01') as DocCell[]).find((c) => c.kind === 'work')?.sub).toBe('Balconista · Int. 1h')
  })

  it('agrupa por setor com linha de grupo e totais de horas por pessoa', () => {
    const doc = buildDocument(ds, baseOptions(...WEEK))
    const body = doc.sections[0]!.tables[0]!.body
    expect(body.filter((r) => r[0]?.kind === 'group').map((r) => r[0]?.text)).toEqual(['Caixa', 'Peixaria'])
    const firstWorker = dataRows(doc.sections[0]!.tables[0]!)[0] as DocCell[]
    expect(firstWorker[8]?.text).toMatch(/^\d+h\d\d$/)
    const ungrouped = buildDocument(ds, baseOptions(...WEEK, { groupByDept: false }))
    expect(ungrouped.sections[0]!.tables[0]!.body.some((r) => r[0]?.kind === 'group')).toBe(false)
  })

  it('filtros de setor e de funcionários', () => {
    const doc = buildDocument(ds, baseOptions(...WEEK, { department: 'Peixaria' }))
    const names = dataRows(doc.sections[0]!.tables[0]!).map((r) => r[0]?.text)
    expect(names).toHaveLength(3)
    const sel = buildDocument(ds, baseOptions(...WEEK, { employeeIds: ['e01', 'e02'] }))
    expect(dataRows(sel.sections[0]!.tables[0]!)).toHaveLength(2)
  })

  it('feriado cadastrado aparece no cabeçalho do dia', () => {
    const doc = buildDocument(makeDataset(3, ...WEEK, { holidays: [{ date: '2026-12-08', name: 'Feriado local' }] }), baseOptions(...WEEK))
    const th = doc.sections[0]!.tables[0]!.head[0]![2] as DocCell
    expect(th.emphasis).toBe('holiday')
    expect(th.sub).toBe('Feriado')
  })

  it('rascunho é identificado; aprovada mostra o responsável', () => {
    const d = buildDocument(ds, baseOptions(...WEEK))
    expect(d.statusLabel).toBe('RASCUNHO')
    expect(d.isApproved).toBe(false)
    expect(d.approvedByLabel).toBeNull()
    const ap = buildDocument(makeDataset(3, ...WEEK, { status: 'aprovada', approvedBy: 'Administrador Demo' }), baseOptions(...WEEK))
    expect(ap.isApproved).toBe(true)
    expect(ap.approvedByLabel).toBe('Aprovada por Administrador Demo')
  })

  it('cabeçalho: empresa, loja, período em formato brasileiro', () => {
    const d = buildDocument(ds, baseOptions(...WEEK))
    expect(d.title).toBe('ESCALA DE TRABALHO')
    expect(d.info.find((i) => i.label === 'Período')?.value).toBe('07/12/2026 a 13/12/2026')
    expect(d.info.find((i) => i.label === 'Unidade')?.value).toBe('Peixaria JB de Bangu')
    expect(d.issuedLabel).toBe('01/12/2026')
  })
})

describe('modelo mensal (28, 29, 30 e 31 dias)', () => {
  it.each([
    ['fevereiro 2027 (28)', '2027-02-01', '2027-02-28', 28],
    ['fevereiro 2028 (29)', '2028-02-01', '2028-02-29', 29],
    ['abril 2027 (30)', '2027-04-01', '2027-04-30', 30],
    ['dezembro 2026 (31)', '2026-12-01', '2026-12-31', 31],
  ])('%s: todas as colunas de dia e totais corretos', (_n, from, to, count) => {
    const ds = makeDataset(8, from, to)
    const doc = buildDocument(ds, baseOptions(from, to, { model: 'mensal', orientation: 'landscape' }))
    const tables = doc.sections.flatMap((s) => s.tables)
    // landscape A4 comporta o mês inteiro em uma tabela
    expect(tables).toHaveLength(1)
    const head = tables[0]!.head
    // linha 1: números dos dias; linha 2: iniciais do dia da semana
    const dayCells = head[0]!.filter((c) => /^\d{1,2}$/.test(c.text))
    expect(dayCells).toHaveLength(count)
    const first = dataRows(tables[0]!)[0] as DocCell[]
    const worked = first.slice(2, 2 + count).filter((c) => c.kind === 'work').length
    const off = first.slice(2, 2 + count).filter((c) => c.kind === 'off').length
    const totalsHead = head[0]!.slice(2 + count).map(txt)
    expect(totalsHead).toEqual(['Dias', 'Folgas', 'Horas'])
    expect(first[2 + count]?.text).toBe(String(worked))
    expect(first[3 + count]?.text).toBe(String(off))
  })

  it('retrato A4 divide em blocos de semanas repetindo nome e função; totais só no último bloco', () => {
    const from = '2026-12-01'
    const to = '2026-12-31'
    const doc = buildDocument(makeDataset(8, from, to), baseOptions(from, to, { model: 'mensal', orientation: 'portrait' }))
    const tables = doc.sections.flatMap((s) => s.tables)
    expect(tables.length).toBeGreaterThan(1)
    for (const t of tables) {
      expect(t.fixedCols).toBe(2)
      expect(t.head[0]!.slice(0, 2).map(txt)).toEqual(['Funcionário', 'Função'])
    }
    const lastHead = tables[tables.length - 1]!.head[0]!.map(txt)
    expect(lastHead.slice(-3)).toEqual(['Dias', 'Folgas', 'Horas'])
    expect(tables[0]!.head[0]!.map(txt)).not.toContain('Dias')
    // cada dia do mês aparece exatamente uma vez
    const days = tables.flatMap((t) => t.head[0]!.filter((c) => /^\d{1,2}$/.test(c.text)))
    expect(days).toHaveLength(31)
  })
})

describe('modelo detalhado', () => {
  const ds = makeDataset(3, ...WEEK)
  it('uma linha por dia com entrada, saída, intervalo e jornada; subtotal semanal confere', () => {
    const doc = buildDocument(ds, baseOptions(...WEEK, { model: 'detalhado', groupByDept: false }))
    const t = doc.sections[0]!.tables[0]!
    expect(t.head[0]!.map(txt)).toEqual(['Data', 'Dia', 'Entrada', 'Saída', 'Intervalo', 'Jornada', 'Observações'])
    const groups = t.body.filter((r) => r[0]?.kind === 'group')
    expect(groups).toHaveLength(3) // um cabeçalho por funcionário
    const first = t.body.find((r) => r[2]?.text === '07:00')!
    expect(first.map(txt)).toEqual(['07/12', 'Seg', '07:00', '16:24', '1h00', '8h24', ''])
    const totals = t.body.filter((r) => r[0]?.kind === 'total')
    expect(totals[0]!.map(txt).join(' ')).toMatch(/Total do período/)
    // total do período do 1º funcionário = soma das jornadas dos dias de trabalho
    const emp0 = t.body.slice(1, t.body.indexOf(totals[0]!))
    const worked = emp0.filter((r) => r[2]?.kind === 'work')
    expect(totals[0]!.map(txt).join(' ')).toContain(`${worked.length} dias`)
  })
})

describe('modelo individual', () => {
  it('uma seção por funcionário, com quebra de página, calendário e totais', () => {
    const ds = makeDataset(4, '2026-12-07', '2026-12-20')
    const doc = buildDocument(ds, baseOptions('2026-12-07', '2026-12-20', { model: 'individual', groupByDept: false }))
    expect(doc.sections).toHaveLength(4)
    expect(doc.sections.map((s) => !!s.pageBreakBefore)).toEqual([false, true, true, true])
    const s = doc.sections[0]!
    expect(s.heading).toBe('Funcionário 01')
    expect(s.paragraphs!.join(' ')).toContain('Peixaria JB de Bangu')
    expect(s.paragraphs!.join(' ')).toContain('Peixeiro')
    const t = s.tables[0]!
    expect(t.head[0]!.map(txt)).toEqual(['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'])
    expect(t.body).toHaveLength(2) // duas semanas
    expect(s.paragraphs!.join(' ')).toMatch(/Dias trabalhados: \d+/)
  })
  it('filtra pelo funcionário escolhido', () => {
    const ds = makeDataset(4, ...WEEK)
    const doc = buildDocument(ds, baseOptions(...WEEK, { model: 'individual', employeeIds: ['e02'] }))
    expect(doc.sections).toHaveLength(1)
    expect(doc.sections[0]!.heading).toBe('Funcionário 03')
  })
})

describe('relatório gerencial', () => {
  const ds = makeDataset(10, '2026-12-07', '2026-12-13')
  it('traz indicadores, setores, cobertura e déficits e NÃO traz nomes de funcionários', () => {
    const doc = buildDocument(ds, baseOptions('2026-12-07', '2026-12-13', { model: 'gerencial' }))
    expect(doc.title).toBe('RELATÓRIO GERENCIAL DE ESCALA')
    const text = JSON.stringify(doc)
    expect(text).not.toContain('Funcionário 01')
    expect(text).toContain('Funcionários escalados')
    expect(text).toContain('Horas escaladas')
    expect(text).toContain('Falta 1 funcionário')
    const headings = doc.sections.map((s) => s.heading)
    expect(headings).toEqual(expect.arrayContaining(['Resumo', 'Equipes por setor', 'Cobertura por dia', 'Déficits operacionais', 'Alertas']))
  })
  it('horas totais = soma das jornadas líquidas do período', () => {
    const doc = buildDocument(ds, baseOptions('2026-12-07', '2026-12-13', { model: 'gerencial' }))
    const expected = ds.entries.filter((e) => e.kind === 'trabalho').reduce((s, e) => s + (e.end! - e.start! - (e.breakMinutes ?? 0)), 0)
    const row = doc.sections[0]!.tables[0]!.body.find((r) => r[0]?.text === 'Horas escaladas')!
    expect(row[1]!.text).toBe(`${Math.floor(expected / 60)}h${String(expected % 60).padStart(2, '0')}`)
  })
})

describe('relatório gerencial: horários de pico', () => {
  const opts = baseOptions(...WEEK, { model: 'gerencial' })
  const cell = { date: '2026-12-12', departmentId: 'd-peix', start: 600, end: 840, required: 3, assigned: 2 }
  const section = (peaks?: (typeof cell)[]) => buildDocument(makeDataset(6, ...WEEK, { peaks }), opts).sections.find((s) => s.heading === 'Horários de pico')

  it('lista cada pico com o que falta', () => {
    expect(section([cell, { ...cell, assigned: 3 }])?.paragraphs).toEqual([
      '12/12 (sábado), 10:00–14:00, setor Peixaria: 2 de 3 pessoas. Faltam 1.',
      '12/12 (sábado), 10:00–14:00, setor Peixaria: 3 de 3 pessoas.',
    ])
  })

  it('sem picos, ou fora do período, a seção não aparece', () => {
    expect(section()).toBeUndefined()
    expect(section([{ ...cell, date: '2026-12-20' }])).toBeUndefined()
  })
})

describe('texto para WhatsApp', () => {
  it('segue o formato pedido, com dados reais da escala', () => {
    const ds = makeDataset(2, ...WEEK)
    const t = buildWhatsAppText(ds, baseOptions(...WEEK, { employeeIds: ['e01'] }))
    expect(t.split('\n').slice(0, 3)).toEqual(['ESCALA DE TRABALHO', 'Peixaria JB de Bangu', 'Período: 07/12 a 13/12'])
    expect(t).toContain('Funcionário: Funcionário 02')
    expect(t).toMatch(/Segunda: (\d\d)h às (\d\d)h/)
    expect(t).toMatch(/Terça: (FOLGA|\d\dh às \d\dh)/)
    expect(t).not.toMatch(/undefined|NaN/)
  })
  it('minutos aparecem quando não são zero e múltiplas semanas mostram a data', () => {
    const ds = makeDataset(1, '2026-12-07', '2026-12-14')
    const t = buildWhatsAppText(ds, baseOptions('2026-12-07', '2026-12-14'))
    expect(t).toContain('Quarta 09/12: 09h36 às 19h')
    expect(t).toContain('Segunda 07/12: FOLGA')
    expect(t).toContain('Segunda 07/12:')
    expect(t).toContain('Segunda 14/12:')
  })
  it('rascunho avisa no texto', () => {
    const t = buildWhatsAppText(makeDataset(1, ...WEEK), baseOptions(...WEEK))
    expect(t).toContain('RASCUNHO')
    expect(eachDay(...WEEK)).toHaveLength(7)
  })
})
