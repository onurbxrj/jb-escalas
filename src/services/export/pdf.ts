import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { CellHookData, RowInput, Styles } from 'jspdf-autotable'
import { MARGIN_MM, PAPER_MM } from '@/domain/export/build'
import type { CellKind, DocCell, DocTable, ExportDocument } from '@/domain/export/types'

type RGB = [number, number, number]
const INK: RGB = [23, 23, 23]
const BRAND: RGB = [250, 204, 21]
const BRAND_SOFT: RGB = [254, 249, 195]
const TEXT: RGB = [15, 23, 42]
const MUTED: RGB = [71, 85, 105]
const LINE: RGB = [203, 213, 225]
const HAIR: RGB = [226, 232, 240]
const FILL: Partial<Record<CellKind, RGB>> = {
  work: [255, 255, 255],
  off: [241, 245, 249],
  vacation: [219, 234, 254],
  leave: [237, 233, 254],
  unavailable: [255, 237, 213],
  away: [204, 251, 241],
  conflict: [254, 226, 226],
  group: [255, 255, 255],
  total: [255, 255, 255],
}

const HEADER_H = 17
const INFO_H = 15
const COMPACT_TOP = MARGIN_MM + 11
const FOOTER_H = 16

export interface LayoutCell {
  /** identifica a tabela (seção.tabela) e a linha de origem, para detectar grupos órfãos */
  table: string
  row: number
  group: boolean
  page: number
  x: number
  y: number
  w: number
  h: number
  text: string
  fontSize: number
  section: 'head' | 'body'
}

export interface PdfResult {
  doc: jsPDF
  pages: number
  /** posição de cada célula desenhada (usado nos testes de margem/cabeçalho repetido) */
  layout: LayoutCell[]
}

const baseFont = (doc: ExportDocument) => {
  const t = { a4: { landscape: 8, portrait: 7.5 }, a3: { landscape: 10, portrait: 8.5 } }[doc.paper][doc.orientation]
  if (doc.model === 'individual') return t + 2
  return doc.model === 'mensal' ? Math.max(6.5, t - 1) : t
}

const toRaw = (c: DocCell, bold = false) => ({
  content: c.text,
  colSpan: c.colSpan,
  styles: { halign: c.align ?? 'left', fontStyle: c.bold || bold ? ('bold' as const) : ('normal' as const) } satisfies Partial<Styles>,
  // preserva a célula original para os hooks
  __cell: c,
})

/** Horário em destaque; folga em segundo plano. */
const isBold = (c: DocCell) => c.kind !== 'off' && !!(c.bold || c.kind === 'group' || c.kind === 'work')

function chip(pdf: jsPDF, label: string, x: number, y: number, w: number, fill: RGB, text: RGB) {
  pdf.setFillColor(...fill)
  pdf.roundedRect(x, y, w, 6.2, 3.1, 3.1, 'F')
  pdf.setTextColor(...text)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(7.5)
  pdf.text(label, x + w / 2, y + 4.3, { align: 'center' })
}

function drawFirstHeader(pdf: jsPDF, d: ExportDocument): number {
  const W = pdf.internal.pageSize.getWidth()
  const x = MARGIN_MM
  const w = W - 2 * MARGIN_MM
  let tx = x
  if (d.showLogo) {
    pdf.setFillColor(...INK)
    pdf.roundedRect(x, MARGIN_MM, 12.5, 12.5, 2.2, 2.2, 'F')
    pdf.setTextColor(...BRAND)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(13)
    pdf.text('JB', x + 6.25, MARGIN_MM + 8, { align: 'center' })
    tx = x + 17
  }
  pdf.setTextColor(...MUTED)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(7.5)
  pdf.text(d.company.toUpperCase(), tx, MARGIN_MM + 3.4, { charSpace: 0.35 })
  pdf.setTextColor(...INK)
  pdf.setFontSize(18)
  pdf.text(d.title.charAt(0) + d.title.slice(1).toLowerCase(), tx, MARGIN_MM + 11.2)
  chip(pdf, d.statusLabel, x + w - 34, MARGIN_MM + 3.2, 34, d.isApproved ? [220, 252, 231] : BRAND, INK)

  // filete: traço curto da marca sobre linha fina
  pdf.setDrawColor(...HAIR)
  pdf.setLineWidth(0.25)
  pdf.line(x, MARGIN_MM + HEADER_H - 1, x + w, MARGIN_MM + HEADER_H - 1)
  pdf.setFillColor(...BRAND)
  pdf.rect(x, MARGIN_MM + HEADER_H - 1.5, 22, 1, 'F')

  // linha de informações
  const colW = w / d.info.length
  d.info.forEach((i, k) => {
    const cx = x + k * colW + (k > 0 ? 4 : 0)
    if (k > 0) pdf.line(x + k * colW, MARGIN_MM + HEADER_H + 2.6, x + k * colW, MARGIN_MM + HEADER_H + 10.6)
    pdf.setTextColor(...MUTED)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7)
    pdf.text(i.label, cx, MARGIN_MM + HEADER_H + 5)
    pdf.setTextColor(...TEXT)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.text(pdf.splitTextToSize(i.value, colW - 7)[0] as string, cx, MARGIN_MM + HEADER_H + 10)
  })
  return MARGIN_MM + HEADER_H + INFO_H
}

function drawCompactHeader(pdf: jsPDF, d: ExportDocument, period: string) {
  const W = pdf.internal.pageSize.getWidth()
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8)
  pdf.setTextColor(...INK)
  pdf.text(d.company.toUpperCase(), MARGIN_MM, MARGIN_MM + 4)
  pdf.setFont('helvetica', 'normal')
  pdf.setTextColor(...MUTED)
  pdf.text(`${d.storeName} · ${period}`, MARGIN_MM + pdf.getTextWidth(d.company.toUpperCase()) + 3, MARGIN_MM + 4)
  chip(pdf, d.statusLabel, W - MARGIN_MM - 28, MARGIN_MM - 0.3, 28, d.isApproved ? [220, 252, 231] : BRAND, INK)
  pdf.setDrawColor(...LINE)
  pdf.setLineWidth(0.2)
  pdf.line(MARGIN_MM, MARGIN_MM + 7, W - MARGIN_MM, MARGIN_MM + 7)
}

function drawFooter(pdf: jsPDF, d: ExportDocument, page: number, total: number) {
  const W = pdf.internal.pageSize.getWidth()
  const H = pdf.internal.pageSize.getHeight()
  let x = MARGIN_MM
  const y = H - MARGIN_MM - 7
  const k = Math.max(1, Math.min(W, H) / 210) // A3 ganha rodapé proporcional
  pdf.setFontSize(7 * k)
  pdf.setFont('helvetica', 'normal')
  d.legend.forEach((l) => {
    pdf.setFillColor(...(FILL[l.kind] ?? [255, 255, 255]))
    pdf.setDrawColor(...LINE)
    pdf.setLineWidth(0.2)
    pdf.rect(x, y - 2.6 * k, 3.4 * k, 3.4 * k, 'FD')
    pdf.setTextColor(...TEXT)
    pdf.text(l.label, x + 4.6 * k, y)
    x += 4.6 * k + pdf.getTextWidth(l.label) + 5
  })
  pdf.setDrawColor(...LINE)
  pdf.line(MARGIN_MM, H - MARGIN_MM - 4.2, W - MARGIN_MM, H - MARGIN_MM - 4.2)
  pdf.setTextColor(...MUTED)
  const meta = [`Emitida em ${d.issuedLabel}`, d.versionLabel, d.statusLabel, d.approvedByLabel].filter(Boolean).join(' · ')
  pdf.text(meta, MARGIN_MM, H - MARGIN_MM)
  pdf.text(`Página ${page} de ${total}`, W - MARGIN_MM, H - MARGIN_MM, { align: 'right' })
}

function drawWatermark(pdf: jsPDF, d: ExportDocument) {
  if (d.isApproved) return
  const W = pdf.internal.pageSize.getWidth()
  const H = pdf.internal.pageSize.getHeight()
  const G = (pdf as unknown as { GState: new (o: { opacity: number }) => unknown }).GState
  pdf.saveGraphicsState()
  pdf.setGState(new G({ opacity: 0.07 }) as never)
  pdf.setTextColor(...INK)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(Math.min(W, H) * 0.3)
  pdf.text(d.statusLabel, W / 2, H / 2, { align: 'center', angle: 32 })
  pdf.restoreGraphicsState()
}

/** Quebra o texto na largura da célula (até 3 linhas; a última recebe reticências se ainda sobrar). */
function wrapLines(doc: jsPDF, text: string, width: number, fontSize: number, bold: boolean): string[] {
  doc.setFont('helvetica', bold ? 'bold' : 'normal')
  doc.setFontSize(fontSize)
  const all = doc.splitTextToSize(text, Math.max(8, width)) as string[]
  if (all.length <= 3) return all
  const last = (all.slice(2).join(' ')).slice(0, 40)
  return [all[0] as string, all[1] as string, last.length < all.slice(2).join(' ').length ? `${last.slice(0, -1)}…` : last]
}

function tableOptions(pdf: jsPDF, d: ExportDocument, t: DocTable, startY: number, layout: LayoutCell[], font: number, key: string, offset: number) {
  const W = pdf.internal.pageSize.getWidth()
  const usable = W - 2 * MARGIN_MM
  const sum = t.weights.reduce((a, b) => a + b, 0)
  const columnStyles: Record<number, Partial<Styles>> = {}
  t.weights.forEach((wt, i) => (columnStyles[i] = { cellWidth: (wt / sum) * usable }))
  const tall = d.model === 'individual'
  const rawOf = (c: { raw: unknown }) => (c.raw as { __cell?: DocCell } | undefined)?.__cell

  const head: RowInput[] = t.head.map((r) => r.map((c) => toRaw(c, true)))
  const body: RowInput[] = t.body.map((r, ri) => r.map((c) => ({ ...toRaw(c), __ri: ri + offset })))

  return {
    startY,
    head,
    body,
    theme: 'plain' as const,
    tableWidth: usable,
    margin: { left: MARGIN_MM, right: MARGIN_MM, top: COMPACT_TOP, bottom: MARGIN_MM + FOOTER_H },
    showHead: 'everyPage' as const,
    rowPageBreak: 'avoid' as const,
    columnStyles,
    styles: {
      font: 'helvetica',
      fontSize: font,
      cellPadding: tall ? 2 : d.model === 'mensal' ? 1.2 : 1.7,
      minCellHeight: tall ? 17 : 0,
      lineColor: HAIR,
      lineWidth: d.model === 'mensal' ? 0.15 : { bottom: 0.2 },
      textColor: TEXT,
      valign: 'middle' as const,
      overflow: 'linebreak' as const,
    },
    headStyles: { fillColor: INK, textColor: [255, 255, 255] as RGB, fontStyle: 'bold' as const, halign: 'center' as const, ...(tall && { minCellHeight: 9 }) },
    didParseCell: (h: CellHookData) => {
      const c = rawOf(h.cell)
      if (!c) return
      // branco não é pintado: cobriria a linha fina da linha de cima
      if (c.kind && FILL[c.kind] && !['work', 'group', 'total'].includes(c.kind)) h.cell.styles.fillColor = FILL[c.kind] as RGB
      if (c.emphasis) {
        h.cell.styles.fillColor = c.emphasis === 'holiday' ? BRAND_SOFT : BRAND
        h.cell.styles.textColor = INK
      }
      if (c.kind === 'work') h.cell.styles.fontStyle = 'bold'
      if (c.kind === 'off') {
        h.cell.styles.fontStyle = 'normal'
        h.cell.styles.textColor = MUTED
      }
      if (c.kind === 'group') {
        h.cell.styles.textColor = INK
        h.cell.styles.cellPadding = { top: 1.7, bottom: 1.7, right: 1.2, left: 3 }
      }
      // células com texto + detalhe são desenhadas manualmente: quebra o texto em até 3 linhas
      // (nomes longos nunca são cortados) e reserva a altura de todas as linhas
      if (c.sub) {
        const width = c.colSpan && c.colSpan > 1 ? usable : Number(h.cell.styles.cellWidth)
        const lines = wrapLines(h.doc, c.text, (Number.isFinite(width) ? width : usable) - 2.8, h.cell.styles.fontSize, isBold(c))
        h.cell.text = Array(lines.length + 1).fill('')
      }
    },
    didDrawCell: (h: CellHookData) => {
      const c = rawOf(h.cell)
      const { x, y, width: w, height: ht } = h.cell
      const first = (h.cell.raw as { content?: string } | undefined)?.content ?? ''
      const rowIdx = h.section === 'body' ? ((h.cell.raw as { __ri?: number } | undefined)?.__ri ?? -1) : -1
      layout.push({ table: key, row: rowIdx, group: c?.kind === 'group', page: h.doc.getCurrentPageInfo().pageNumber, x, y, w, h: ht, text: first, fontSize: h.cell.styles.fontSize, section: h.section === 'head' ? 'head' : 'body' })
      if (c?.kind === 'group') {
        h.doc.setFillColor(...BRAND)
        h.doc.rect(x, y + ht * 0.22, 1, ht * 0.56, 'F')
      }
      if (!c?.sub) return
      const f1 = h.cell.styles.fontSize
      const f2 = Math.max(5.5, f1 - 1.8)
      const mm = (pt: number) => pt * 0.3528
      const bold = isBold(c)
      const lines = wrapLines(h.doc, c.text, w - 2.8, f1, bold)
      const block = lines.length * mm(f1) * 1.15 + mm(f2) * 1.15
      const top = y + (ht - block) / 2
      const cx = c.align === 'left' || !c.align ? x + (c.kind === 'group' ? 3 : 1.4) : x + w / 2
      const al = c.align === 'left' || !c.align ? 'left' : 'center'
      h.doc.setFont('helvetica', bold ? 'bold' : 'normal')
      h.doc.setFontSize(f1)
      h.doc.setTextColor(...(c.kind === 'group' ? INK : c.kind === 'off' ? MUTED : TEXT))
      lines.forEach((ln, i) => h.doc.text(ln, cx, top + mm(f1) * (0.9 + 1.15 * i), { align: al }))
      h.doc.setFont('helvetica', 'normal')
      h.doc.setFontSize(f2)
      h.doc.setTextColor(...MUTED)
      h.doc.text(c.sub, cx, top + lines.length * mm(f1) * 1.15 + mm(f2) * 0.9, { align: al })
    },
  }
}

/** Gera o PDF do documento (texto vetorial selecionável, A4/A3, retrato/paisagem). */
export function renderPdf(d: ExportDocument): PdfResult {
  // Passe 1 desenha normalmente; se algum rótulo de grupo (setor/funcionário) ficou sozinho no fim de uma
  // página, os passes seguintes forçam a quebra ANTES dele, para o grupo ir junto com suas linhas.
  const breaks = new Set<string>()
  let result = renderOnce(d, breaks)
  for (let pass = 0; pass < 8; pass++) {
    const orphans = [...findOrphanGroups(d, result.layout), ...findSplitTables(d, result.layout)]
    const fresh = orphans.filter((o) => !breaks.has(o))
    if (fresh.length === 0) break
    for (const o of fresh) {
      breaks.add(o)
      // tabela movida inteira para a página seguinte: os cortes de linha antigos dela deixam de valer
      if (o.startsWith('S:')) for (const b of [...breaks]) if (!b.startsWith('S:') && b.split(':')[0] === o.slice(2)) breaks.delete(b)
    }
    result = renderOnce(d, breaks)
  }
  return result
}

/** Linhas de grupo que são a última linha de dados da página (e não o fim da tabela). Retorna "tabela:linha". */
function findOrphanGroups(d: ExportDocument, layout: LayoutCell[]): string[] {
  const bodies = new Map<string, DocTable['body']>()
  d.sections.forEach((s, si) => s.tables.forEach((t, ti) => bodies.set(`${si}.${ti}`, t.body)))
  const out = new Set<string>()
  const pages = new Map<number, LayoutCell[]>()
  for (const c of layout) if (c.section === 'body' && c.row >= 0) pages.set(c.page, [...(pages.get(c.page) ?? []), c])
  for (const [, cells] of pages) {
    const last = cells.reduce((a, b) => (b.y > a.y || (b.y === a.y && b.row > a.row) ? b : a))
    const body = bodies.get(last.table)
    if (!body || !last.group || last.row >= body.length - 1) continue
    let r = last.row
    while (r > 0 && body[r - 1]?.[0]?.kind === 'group') r--
    out.add(`${last.table}:${r}`)
  }
  return [...out]
}

/**
 * Tabelas que foram partidas entre páginas mas CABERIAM inteiras em uma página: o passe seguinte move a
 * tabela (com seu título) para a página nova. Retorna chaves "S:seção.tabela".
 */
function findSplitTables(d: ExportDocument, layout: LayoutCell[]): string[] {
  const { h } = PAPER_MM[d.paper]
  const pageH = d.orientation === 'landscape' ? PAPER_MM[d.paper].w : h
  const capacity = pageH - MARGIN_MM - FOOTER_H - COMPACT_TOP - 14 // folga para o título da seção
  const byTable = new Map<string, LayoutCell[]>()
  for (const c of layout) byTable.set(c.table, [...(byTable.get(c.table) ?? []), c])
  const out: string[] = []
  for (const [table, cells] of byTable) {
    const pages = new Set(cells.map((c) => c.page))
    if (pages.size < 2) continue
    // altura natural = cabeçalho (uma vez) + soma das linhas de dados
    const rowH = new Map<number, number>()
    for (const c of cells) if (c.section === 'body') rowH.set(c.row, Math.max(rowH.get(c.row) ?? 0, c.h))
    const headH = Math.max(0, ...cells.filter((c) => c.section === 'head').map((c) => c.h)) * (d.model === 'mensal' ? 2 : 1)
    const total = headH + [...rowH.values()].reduce((a, b) => a + b, 0)
    if (total <= capacity) out.push(`S:${table}`)
  }
  return out
}

function renderOnce(d: ExportDocument, breaks: Set<string>): PdfResult {
  const { w, h } = PAPER_MM[d.paper]
  const pdf = new jsPDF({ orientation: d.orientation, unit: 'mm', format: [w, h] })
  pdf.setProperties({ title: `${d.title} — ${d.storeName}`, subject: d.statusLabel, creator: 'JB Escalas' })
  const W = pdf.internal.pageSize.getWidth()
  const H = pdf.internal.pageSize.getHeight()
  const usable = W - 2 * MARGIN_MM
  const bottom = H - MARGIN_MM - FOOTER_H
  const font = baseFont(d)
  const layout: LayoutCell[] = []
  const period = d.info.find((i) => i.label === 'Período')?.value ?? ''
  let y = drawFirstHeader(pdf, d)
  const ensure = (need: number) => {
    if (y + need > bottom) {
      pdf.addPage()
      y = COMPACT_TOP
    }
  }
  const lastY = () => (pdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y

  d.sections.forEach((s, si) => {
    if (s.pageBreakBefore && si > 0) {
      pdf.addPage()
      y = COMPACT_TOP
    }
    if (breaks.has(`S:${si}.0`) && y > COMPACT_TOP + 1) {
      pdf.addPage()
      y = COMPACT_TOP
    }
    if (s.heading) {
      ensure(18)
      pdf.setFillColor(...BRAND)
      pdf.rect(MARGIN_MM, y + 0.6, 1.2, 5, 'F')
      pdf.setTextColor(...INK)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(11)
      pdf.text(s.heading, MARGIN_MM + 3.4, y + 4.6)
      y += 9
    }
    for (const p of s.paragraphs ?? []) {
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9.5)
      pdf.setTextColor(...TEXT)
      const lines = pdf.splitTextToSize(p, usable) as string[]
      ensure(lines.length * 4.6 + 1)
      pdf.text(lines, MARGIN_MM, y + 3.4)
      y += lines.length * 4.6 + 1.2
    }
    s.tables.forEach((t, ti) => {
      const key = `${si}.${ti}`
      if (ti > 0 && breaks.has(`S:${key}`) && y > COMPACT_TOP + 1) {
        pdf.addPage()
        y = COMPACT_TOP
      }
      if (t.title) {
        ensure(24)
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(8.5)
        pdf.setTextColor(...MUTED)
        pdf.text(t.title, MARGIN_MM, y + 3)
        y += 5
      }
      // divide a tabela nos pontos de quebra forçada (grupos que ficariam órfãos)
      const cuts = [...breaks].filter((b) => b.startsWith(`${key}:`)).map((b) => Number(b.split(':')[1])).sort((a, b) => a - b)
      const bounds = [0, ...cuts, t.body.length]
      for (let p = 0; p < bounds.length - 1; p++) {
        const from = bounds[p] as number
        const to = bounds[p + 1] as number
        if (to <= from && t.body.length > 0) continue
        if (p > 0) {
          pdf.addPage()
          y = COMPACT_TOP
        }
        autoTable(pdf, tableOptions(pdf, d, { ...t, body: t.body.slice(from, to) }, y, layout, font, key, from))
        // a tabela pode ter quebrado de página: o fluxo continua SEMPRE na última página, abaixo do fim dela
        pdf.setPage(pdf.getNumberOfPages())
        y = lastY() + 5
      }
    })
  })

  const total = pdf.getNumberOfPages()
  for (let p = 1; p <= total; p++) {
    pdf.setPage(p)
    if (p > 1) drawCompactHeader(pdf, d, period)
    drawFooter(pdf, d, p, total)
    drawWatermark(pdf, d)
  }
  return { doc: pdf, pages: total, layout }
}

export const PDF_LAYOUT = { COMPACT_TOP, FOOTER_H, MARGIN: MARGIN_MM }
