import { describe, expect, it } from 'vitest'
import { buildDocument } from '@/domain/export/build'
import { baseOptions, makeDataset } from '@/domain/export/fixtures'
import type { ExportOptions } from '@/domain/export/types'
import { PDF_LAYOUT, renderPdf } from './pdf'
import type { PdfResult } from './pdf'

const gen = (n: number, from: string, to: string, o: Partial<ExportOptions> = {}, over: Record<string, unknown> = {}) => {
  const ds = makeDataset(n, from, to, over)
  const opts = baseOptions(from, to, o)
  return { ds, opts, res: renderPdf(buildDocument(ds, opts)) }
}

/** Nada fora das margens, nada sobre o rodapé, fonte nunca abaixo de 6,5 pt. */
function assertInsideMargins(r: PdfResult) {
  const W = r.doc.internal.pageSize.getWidth()
  const H = r.doc.internal.pageSize.getHeight()
  const eps = 0.6
  for (const c of r.layout) {
    expect(c.x, `x da célula "${c.text}"`).toBeGreaterThanOrEqual(PDF_LAYOUT.MARGIN - eps)
    expect(c.x + c.w, `borda direita de "${c.text}"`).toBeLessThanOrEqual(W - PDF_LAYOUT.MARGIN + eps)
    expect(c.y + c.h, `base de "${c.text}" p.${c.page}`).toBeLessThanOrEqual(H - PDF_LAYOUT.MARGIN - PDF_LAYOUT.FOOTER_H + eps)
    expect(c.fontSize).toBeGreaterThanOrEqual(6.5)
  }
}

/** Toda página com linhas de dados repete o cabeçalho da tabela; linhas não se sobrepõem. */
function assertHeaderRepeatsAndNoOverlap(r: PdfResult) {
  const byPage = new Map<number, typeof r.layout>()
  for (const c of r.layout) byPage.set(c.page, [...(byPage.get(c.page) ?? []), c])
  for (const [, cells] of byPage) {
    const body = cells.filter((c) => c.section === 'body')
    if (body.length) expect(cells.some((c) => c.section === 'head')).toBe(true)
    // sem sobreposição vertical entre células da mesma coluna
    const col = new Map<number, typeof cells>()
    for (const c of body) col.set(Math.round(c.x), [...(col.get(Math.round(c.x)) ?? []), c])
    for (const [, list] of col) {
      const sorted = [...list].sort((a, b) => a.y - b.y)
      for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.y).toBeGreaterThanOrEqual(sorted[i - 1]!.y + sorted[i - 1]!.h - 0.5)
    }
  }
}

describe('PDF — equipes de 5, 15, 30 e 50 funcionários (semanal)', () => {
  it.each([
    [5, 1],
    [15, 1],
    [30, 2],
    [50, 3],
  ])('%i funcionários: sem cortes, cabeçalho repetido (≥ %i página[s])', (n, minPages) => {
    const { res } = gen(n, '2026-12-07', '2026-12-13')
    expect(res.pages).toBeGreaterThanOrEqual(minPages)
    assertInsideMargins(res)
    assertHeaderRepeatsAndNoOverlap(res)
  })

  it('mais funcionários nunca reduzem a fonte: pagina em vez de encolher', () => {
    const small = gen(5, '2026-12-07', '2026-12-13').res
    const big = gen(50, '2026-12-07', '2026-12-13').res
    const fs = (r: PdfResult) => Math.min(...r.layout.filter((c) => c.section === 'body').map((c) => c.fontSize))
    expect(fs(big)).toBe(fs(small))
    expect(big.pages).toBeGreaterThan(small.pages)
  })

  it('A3 e retrato também respeitam as margens', () => {
    assertInsideMargins(gen(30, '2026-12-07', '2026-12-13', { paper: 'a3' }).res)
    assertInsideMargins(gen(30, '2026-12-07', '2026-12-13', { orientation: 'portrait' }).res)
    assertInsideMargins(gen(30, '2026-12-07', '2026-12-13', { paper: 'a3', orientation: 'portrait' }).res)
  })

  it('nomes longos aparecem inteiros (quebram em linhas, não são cortados)', () => {
    const { res, ds } = gen(10, '2026-12-07', '2026-12-13')
    const longest = ds.employees.reduce((a, b) => (a.name.length >= b.name.length ? a : b)).name
    expect(longest.length).toBeGreaterThan(40)
    assertInsideMargins(res)
  })
})

describe('PDF — mensal (28, 29, 30 e 31 dias)', () => {
  it.each([
    ['2027-02-01', '2027-02-28'],
    ['2028-02-01', '2028-02-29'],
    ['2027-04-01', '2027-04-30'],
    ['2026-12-01', '2026-12-31'],
  ])('%s a %s: mês inteiro legível, sem cortes (paisagem e retrato)', (from, to) => {
    for (const orientation of ['landscape', 'portrait'] as const) {
      const { res } = gen(30, from, to, { model: 'mensal', orientation })
      assertInsideMargins(res)
      assertHeaderRepeatsAndNoOverlap(res)
    }
  })

  it('paisagem A4 comporta 31 dias em uma largura sem dividir colunas', () => {
    const doc = buildDocument(makeDataset(10, '2026-12-01', '2026-12-31'), baseOptions('2026-12-01', '2026-12-31', { model: 'mensal' }))
    expect(doc.sections[0]!.tables).toHaveLength(1)
  })
})

describe('PDF — demais modelos e identificação', () => {
  it.each(['detalhado', 'individual', 'gerencial'] as const)('modelo %s respeita margens', (model) => {
    assertInsideMargins(gen(20, '2026-12-07', '2026-12-20', { model }).res)
  })

  it('PDF é real: começa com %PDF, tem metadados e o texto é vetorial', () => {
    const { res } = gen(5, '2026-12-07', '2026-12-13', {}, { status: 'aprovada', approvedBy: 'Administrador' })
    const bytes = new Uint8Array(res.doc.output('arraybuffer'))
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-')
    const raw = String.fromCharCode(...bytes)
    expect(raw).toContain('/Title')
    expect(raw).not.toContain('/Subtype /Image') // nada de captura de tela
  })

  it('rascunho recebe marca d’água; aprovada não', () => {
    const draft = String.fromCharCode(...new Uint8Array(gen(3, '2026-12-07', '2026-12-13').res.doc.output('arraybuffer')))
    const ok = String.fromCharCode(...new Uint8Array(gen(3, '2026-12-07', '2026-12-13', {}, { status: 'aprovada', approvedBy: 'X' }).res.doc.output('arraybuffer')))
    expect(draft).toContain('/ca 0.07')
    expect(ok).not.toContain('/ca 0.07')
  })
})

describe('PDF — quebras de página inteligentes (sem grupo órfão)', () => {
  /** Nenhuma página termina com rótulo de setor/funcionário sozinho (a menos que seja o fim da tabela). */
  function orphans(model: ExportOptions['model'], n: number, from = '2026-12-07', to = '2026-12-20', o: Partial<ExportOptions> = {}) {
    const ds = makeDataset(n, from, to)
    const doc = buildDocument(ds, baseOptions(from, to, { model, ...o }))
    const res = renderPdf(doc)
    const bodies = new Map<string, number>()
    doc.sections.forEach((s, si) => s.tables.forEach((t, ti) => bodies.set(`${si}.${ti}`, t.body.length)))
    const byPage = new Map<number, typeof res.layout>()
    for (const c of res.layout) if (c.section === 'body' && c.row >= 0) byPage.set(c.page, [...(byPage.get(c.page) ?? []), c])
    const bad: string[] = []
    for (const [page, cells] of byPage) {
      const last = cells.reduce((a, b) => (b.y > a.y || (b.y === a.y && b.row > a.row) ? b : a))
      if (last.group && last.row < (bodies.get(last.table) ?? 0) - 1) bad.push(`p${page} ${last.table}:${last.row}`)
    }
    return { bad, res }
  }

  it('semanal: varre equipes de 6 a 40 pessoas em 2 semanas', () => {
    for (let n = 6; n <= 40; n += 2) expect(orphans('semanal', n).bad, `${n} funcionários`).toEqual([])
  })

  it('detalhado (cabeçalho de funcionário + setor): sem órfãos', () => {
    for (const n of [3, 5, 8, 12]) expect(orphans('detalhado', n).bad, `${n} funcionários`).toEqual([])
  })

  it('mensal em retrato: sem órfãos', () => {
    for (const n of [10, 18, 26]) expect(orphans('mensal', n, '2026-12-01', '2026-12-31', { orientation: 'portrait' }).bad, `${n}`).toEqual([])
  })

  it('a correção não perde linhas: todos os funcionários continuam no documento', () => {
    const { res } = orphans('semanal', 30)
    const rows = new Set(res.layout.filter((c) => c.section === 'body' && !c.group).map((c) => `${c.table}:${c.row}`))
    expect(rows.size).toBeGreaterThanOrEqual(30)
  })
})

describe('PDF — tabela que cabe em uma página não é partida entre páginas', () => {
  it('semanal com 10 pessoas em 4 semanas: cada semana fica inteira em uma única página', () => {
    const ds = makeDataset(10, '2026-12-07', '2027-01-03')
    const res = renderPdf(buildDocument(ds, baseOptions('2026-12-07', '2027-01-03')))
    const pagesByTable = new Map<string, Set<number>>()
    for (const c of res.layout) pagesByTable.set(c.table, (pagesByTable.get(c.table) ?? new Set()).add(c.page))
    expect(pagesByTable.size).toBe(4)
    for (const [table, pages] of pagesByTable) expect(pages.size, `tabela ${table}`).toBe(1)
    expect(res.pages).toBeGreaterThanOrEqual(2)
  })

  it('tabela maior que uma página continua sendo paginada (com cabeçalho repetido)', () => {
    const res = renderPdf(buildDocument(makeDataset(50, '2026-12-07', '2026-12-13'), baseOptions('2026-12-07', '2026-12-13')))
    const pages = new Set(res.layout.map((c) => c.page))
    expect(pages.size).toBeGreaterThan(1)
  })

  it('o conteúdo não se perde: todas as linhas continuam presentes depois do reposicionamento', () => {
    const ds = makeDataset(12, '2026-12-07', '2026-12-27')
    const res = renderPdf(buildDocument(ds, baseOptions('2026-12-07', '2026-12-27')))
    const rows = new Set(res.layout.filter((c) => c.section === 'body' && !c.group).map((c) => `${c.table}:${c.row}`))
    expect(rows.size).toBe(12 * 3) // 12 funcionários x 3 semanas
  })
})
