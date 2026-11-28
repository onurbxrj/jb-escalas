import type { DocCell, DocTable, ExportDocument } from './types'

export const PNG = {
  width: 1200,
  margin: 28,
  maxHeight: 1700,
  firstHeader: 140,
  compactHeader: 44,
  footer: 74,
  rowMin: 46,
  font: { body: 15, sub: 12, head: 13 },
} as const

export type Measure = (text: string, px: number, bold: boolean) => number

export type Block =
  | { type: 'heading'; text: string; h: number }
  | { type: 'para'; lines: string[]; h: number }
  | { type: 'thead'; table: DocTable; h: number; widths: number[] }
  | { type: 'trow'; table: DocTable; row: DocCell[]; h: number; widths: number[]; group: boolean }
  | { type: 'gap'; h: number }

export interface PngPagePlan {
  first: boolean
  blocks: Block[]
  /** altura de conteúdo (sem cabeçalho/rodapé da página) */
  contentHeight: number
}

/** Quebra o texto em linhas que cabem na largura (palavras; palavra longa é cortada). */
export function wrap(text: string, width: number, px: number, bold: boolean, measure: Measure): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (measure(next, px, bold) <= width || !cur) cur = next
    else {
      lines.push(cur)
      cur = w
    }
  }
  lines.push(cur)
  return lines
}

const colWidths = (t: DocTable) => {
  const total = PNG.width - 2 * PNG.margin
  const sum = t.weights.reduce((a, b) => a + b, 0)
  return t.weights.map((w) => (w / sum) * total)
}

/** Largura efetiva de cada célula da linha (considera colSpan). */
const spanWidths = (row: DocCell[], widths: number[]) => {
  const out: number[] = []
  let col = 0
  for (const c of row) {
    const span = c.colSpan ?? 1
    out.push(widths.slice(col, col + span).reduce((a, b) => a + b, 0))
    col += span
  }
  return out
}

export function rowHeight(row: DocCell[], widths: number[], measure: Measure): number {
  const ws = spanWidths(row, widths)
  let max: number = PNG.rowMin
  row.forEach((c, i) => {
    const lines = c.text ? wrap(c.text, (ws[i] as number) - 14, PNG.font.body, !!c.bold, measure).slice(0, 3).length : 1
    const h = 12 + lines * 19 + (c.sub ? 15 : 0)
    max = Math.max(max, h)
  })
  return max
}

/**
 * Planeja as imagens: cada página respeita a altura máxima, repete o cabeçalho da tabela,
 * não termina em linha de grupo (setor/funcionário) e nunca comprime a escala em uma só imagem ilegível.
 */
export function planPng(doc: ExportDocument, measure: Measure): PngPagePlan[] {
  const blocks: Block[] = []
  const contentW = PNG.width - 2 * PNG.margin
  doc.sections.forEach((s, si) => {
    if (s.pageBreakBefore && si > 0) blocks.push({ type: 'gap', h: -1 }) // quebra forçada
    if (s.heading) blocks.push({ type: 'heading', text: s.heading, h: 44 })
    for (const p of s.paragraphs ?? []) {
      const lines = wrap(p, contentW, 16, false, measure)
      blocks.push({ type: 'para', lines, h: lines.length * 23 + 6 })
    }
    for (const t of s.tables) {
      const widths = colWidths(t)
      if (t.title) blocks.push({ type: 'heading', text: t.title, h: 36 })
      const headH = t.head.reduce((sum, r) => sum + rowHeight(r, widths, measure), 0)
      blocks.push({ type: 'thead', table: t, h: headH, widths })
      for (const row of t.body) {
        blocks.push({ type: 'trow', table: t, row, h: rowHeight(row, widths, measure), widths, group: row[0]?.kind === 'group' })
      }
      blocks.push({ type: 'gap', h: 18 })
    }
  })

  const pages: PngPagePlan[] = []
  let cur: PngPagePlan = { first: true, blocks: [], contentHeight: 0 }
  let currentThead: Extract<Block, { type: 'thead' }> | null = null
  const limit = (first: boolean) => PNG.maxHeight - (first ? PNG.firstHeader : PNG.compactHeader) - PNG.footer
  const newPage = (repeatHead: boolean) => {
    if (cur.blocks.length) pages.push(cur)
    cur = { first: false, blocks: [], contentHeight: 0 }
    if (repeatHead && currentThead) {
      cur.blocks.push(currentThead)
      cur.contentHeight += currentThead.h
    }
  }
  const push = (b: Block) => {
    cur.blocks.push(b)
    cur.contentHeight += b.h
  }

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i] as Block
    if (b.type === 'gap' && b.h < 0) {
      newPage(false)
      continue
    }
    if (b.type === 'thead') currentThead = b
    let need = b.h
    if (b.type === 'thead') need += (blocks[i + 1] as Block | undefined)?.h ?? 0 // cabeçalho nunca fica sozinho
    if (b.type === 'trow' && b.group) need += (blocks[i + 1] as Block | undefined)?.h ?? 0 // grupo nunca fica órfão
    if (b.type === 'heading') need += 120 // título perto do fim da página vai para a próxima
    if (cur.contentHeight + need > limit(cur.first) && cur.blocks.length) {
      newPage(b.type === 'trow')
    }
    if (b.type === 'gap' && cur.blocks.length === 0) continue
    push(b)
  }
  if (cur.blocks.length) pages.push(cur)
  return pages
}
