import { describe, expect, it } from 'vitest'
import { filterDataset, netMinutes } from '@/domain/export/build'
import { baseOptions, makeDataset } from '@/domain/export/fixtures'
import { buildWorkbook } from './xlsx'

const WEEK = ['2026-12-07', '2026-12-13'] as const

/** O exceljs relê células de hora como Date (época 30/12/1899); converte de volta para fração de dia. */
const frac = (v: unknown) => (v instanceof Date ? (v.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000 : (v as number))
type CF = { ref: string; rules: { formulae: string[] }[] }[]
const cfOf = (ws: unknown) => (ws as { conditionalFormattings: CF }).conditionalFormattings

async function roundTrip(n: number, from: string, to: string, over = {}) {
  const ds = makeDataset(n, from, to, { holidays: [{ date: from, name: 'Feriado' }] })
  const opts = baseOptions(from, to, over)
  const wb = await buildWorkbook(ds, opts)
  // grava e relê o arquivo: o que importa é o XLSX real, não o objeto em memória
  const buf = await wb.xlsx.writeBuffer()
  const mod = (await import('exceljs')) as unknown as { default?: typeof import('exceljs'); Workbook?: typeof import('exceljs').Workbook }
  const Wb = (mod.default?.Workbook ?? mod.Workbook) as typeof import('exceljs').Workbook
  const re = new Wb()
  await re.xlsx.load(buf as ArrayBuffer)
  return { ds, opts, wb: re }
}

// o 1º teste paga a carga a frio do exceljs; com a suíte inteira em paralelo passa dos 5 s padrão
describe('Excel (.xlsx) — arquivo real e editável', { timeout: 30_000 }, () => {
  it('abas Escala, Detalhado, Resumo e Cobertura', async () => {
    const { wb } = await roundTrip(6, ...WEEK)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Escala', 'Detalhado', 'Resumo', 'Cobertura'])
  })

  it('Escala: congelamento de cabeçalho e nomes, filtro, datas reais e larguras', async () => {
    const { wb } = await roundTrip(6, ...WEEK)
    const ws = wb.getWorksheet('Escala')!
    expect(ws.views[0]).toMatchObject({ state: 'frozen', xSplit: 3, ySplit: 5 })
    expect(ws.autoFilter).toBeTruthy()
    const dateCell = ws.getRow(5).getCell(4)
    expect(dateCell.value).toBeInstanceOf(Date)
    expect(dateCell.numFmt).toBe('ddd dd/mm')
    expect((dateCell.value as Date).toISOString().slice(0, 10)).toBe('2026-12-07')
    expect(ws.getColumn(1).width).toBeGreaterThanOrEqual(30)
    expect(ws.getRow(5).getCell(1).value).toBe('Funcionário')
  })

  it('Escala: conteúdo e totais são exatamente os dados filtrados', async () => {
    const { ds, opts, wb } = await roundTrip(8, ...WEEK, { department: 'Peixaria', employeeIds: [] })
    const f = filterDataset(ds, opts)
    const ws = wb.getWorksheet('Escala')!
    const rows = Array.from({ length: f.employees.length }, (_, i) => ws.getRow(6 + i))
    expect(rows.map((r) => r.getCell(1).value)).toEqual(f.employees.map((e) => e.name))
    expect(rows.every((r) => r.getCell(3).value === 'Peixaria')).toBe(true)
    f.employees.forEach((emp, i) => {
      const mine = f.entries.filter((e) => e.employeeId === emp.id)
      const worked = mine.filter((e) => e.kind === 'trabalho').length
      const off = mine.filter((e) => e.kind === 'folga').length
      const minutes = mine.reduce((s, e) => s + netMinutes(e), 0)
      const r = rows[i]!
      // ao reler, o exceljs omite resultado 0 (o XML tem <v>0</v>, conferido no arquivo); por isso "?? 0"
      expect((r.getCell(11).value as { result?: number }).result ?? 0).toBe(worked)
      expect((r.getCell(11).value as { formula: string }).formula).toContain('COUNTIF')
      expect((r.getCell(12).value as { result?: number }).result ?? 0).toBe(off)
      expect(frac(r.getCell(13).value)).toBeCloseTo(minutes / 1440, 8)
      expect(r.getCell(13).numFmt).toBe('[h]:mm')
    })
  })

  it('Escala: cores condicionais para folga, férias, afastamento, indisponível e trabalho', async () => {
    const { wb } = await roundTrip(6, ...WEEK)
    const formulas = cfOf(wb.getWorksheet('Escala')).flatMap((c) => c.rules.map((r) => r.formulae[0]))
    for (const t of ['FOLGA', 'FÉRIAS', 'AFASTAMENTO', 'INDISPON', '":"']) expect(formulas.some((x) => x?.includes(t))).toBe(true)
  })

  it('Detalhado: horários e datas em formato reconhecido pelo Excel', async () => {
    const { wb } = await roundTrip(3, ...WEEK)
    const ws = wb.getWorksheet('Detalhado')!
    const work = ws.getRows(2, ws.rowCount - 1)!.find((r) => r.getCell(6).value === 'Trabalho')!
    expect(work.getCell(1).value).toBeInstanceOf(Date)
    expect(work.getCell(1).numFmt).toBe('dd/mm/yyyy')
    expect(work.getCell(7).numFmt).toBe('hh:mm')
    expect([420, 576]).toContain(Math.round(frac(work.getCell(7).value) * 1440)) // 07:00 ou 09:36
    expect(work.getCell(10).numFmt).toBe('[h]:mm')
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(ws.rowCount - 1).toBe(3 * 7)
  })

  it('Resumo: total com fórmula SUM e valor igual ao filtro', async () => {
    const { ds, opts, wb } = await roundTrip(5, ...WEEK)
    const f = filterDataset(ds, opts)
    const ws = wb.getWorksheet('Resumo')!
    const total = ws.getRow(ws.rowCount)
    expect(total.getCell(1).value).toBe('TOTAL')
    expect((total.getCell(5).value as { formula: string }).formula).toBe(`SUM(E2:E${1 + f.employees.length})`)
    expect((total.getCell(5).value as { result: number }).result).toBe(f.entries.filter((e) => e.kind === 'trabalho').length)
  })

  it('Cobertura: déficit calculado por fórmula e destacado', async () => {
    const { wb } = await roundTrip(5, ...WEEK)
    const ws = wb.getWorksheet('Cobertura')!
    expect(ws.rowCount).toBe(1 + 7)
    expect((ws.getRow(2).getCell(7).value as { formula: string }).formula).toBe('MAX(0,E2-F2)')
    expect((ws.getRow(2).getCell(7).value as { result: number }).result).toBe(1)
    expect(cfOf(ws).length).toBeGreaterThan(0)
  })

  it('mês de 31 dias e 50 funcionários: todas as linhas e colunas presentes', async () => {
    const { wb } = await roundTrip(50, '2026-12-01', '2026-12-31')
    const ws = wb.getWorksheet('Escala')!
    expect(ws.rowCount).toBe(5 + 50)
    expect(ws.getRow(5).getCell(3 + 31).value).toBeInstanceOf(Date)
    expect(ws.getRow(5).getCell(3 + 31 + 1).value).toBe('Dias trab.')
  })
})
