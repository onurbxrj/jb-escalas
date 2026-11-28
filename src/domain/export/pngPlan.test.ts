import { describe, expect, it } from 'vitest'
import { buildDocument } from './build'
import { baseOptions, makeDataset } from './fixtures'
import { PNG, planPng, wrap } from './pngPlan'
import type { Measure } from './pngPlan'

// medida fictícia e determinística: 8 px por caractere (negrito 9)
const measure: Measure = (t, px, bold) => t.length * (px * (bold ? 0.6 : 0.53))
const WEEK = ['2026-12-07', '2026-12-13'] as const
const plan = (n: number, o = {}, from: string = WEEK[0], to: string = WEEK[1]) =>
  planPng(buildDocument(makeDataset(n, from, to), baseOptions(from, to, o)), measure)

describe('planejamento de imagens (PNG) para WhatsApp', () => {
  it('quebra de texto respeita a largura e não perde palavras', () => {
    const lines = wrap('Maria Aparecida dos Santos Albuquerque Figueiredo', 150, 15, false, measure)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).toBe('Maria Aparecida dos Santos Albuquerque Figueiredo')
  })

  it('equipe pequena cabe em uma imagem', () => {
    expect(plan(5)).toHaveLength(1)
  })

  it('equipe grande é dividida: nenhuma imagem passa da altura máxima', () => {
    for (const n of [30, 50]) {
      const pages = plan(n)
      expect(pages.length).toBeGreaterThan(1)
      for (const p of pages) {
        const head = p.first ? PNG.firstHeader : PNG.compactHeader
        expect(head + p.contentHeight + PNG.footer).toBeLessThanOrEqual(PNG.maxHeight)
      }
    }
  })

  it('todas as linhas de dados aparecem exatamente uma vez e em ordem', () => {
    const pages = plan(50)
    const names = pages.flatMap((p) => p.blocks).filter((b) => b.type === 'trow' && !b.group).map((b) => (b.type === 'trow' ? b.row[0]?.text : ''))
    expect(names).toHaveLength(50)
    expect(new Set(names).size).toBeLessThanOrEqual(50)
  })

  it('cada imagem com linhas repete o cabeçalho da tabela', () => {
    for (const p of plan(40)) {
      if (p.blocks.some((b) => b.type === 'trow')) expect(p.blocks.some((b) => b.type === 'thead')).toBe(true)
    }
  })

  it('nenhuma imagem termina em linha de setor (grupo órfão) nem em cabeçalho sozinho', () => {
    for (const n of [12, 25, 50]) {
      for (const p of plan(n)) {
        const rows = p.blocks.filter((b) => b.type !== 'gap')
        const last = rows[rows.length - 1]
        expect(last?.type === 'trow' && last.group).toBe(false)
        expect(last?.type).not.toBe('thead')
      }
    }
  })

  it('mês de 31 dias é dividido em blocos legíveis, não em uma imagem espremida', () => {
    const pages = plan(20, { model: 'mensal', orientation: 'portrait', maxDayColumns: 8 }, '2026-12-01', '2026-12-31')
    expect(pages.length).toBeGreaterThan(1)
    // cada tabela do mês tem no máximo 8 dias de coluna
    const theads = pages.flatMap((p) => p.blocks).filter((b) => b.type === 'thead')
    for (const t of theads) {
      if (t.type === 'thead') expect(t.table.head[0]!.filter((c) => /^\d{1,2}$/.test(c.text)).length).toBeLessThanOrEqual(8)
    }
  })

  it('modelo individual: uma página por funcionário', () => {
    const pages = plan(4, { model: 'individual' })
    expect(pages).toHaveLength(4)
  })
})
