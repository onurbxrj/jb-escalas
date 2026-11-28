import { PNG, planPng, rowHeight, wrap } from '@/domain/export/pngPlan'
import type { Block, Measure, PngPagePlan } from '@/domain/export/pngPlan'
import type { CellKind, DocCell, ExportDocument } from '@/domain/export/types'

const SCALE = 2 // 2400 px de largura real: nítido ao dar zoom no celular
const FONT = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif'
const INK = '#171717'
const BRAND = '#facc15'
const BRAND_SOFT = '#fef9c3'
const TEXT = '#0f172a'
const MUTED = '#475569'
const LINE = '#cbd5e1'
const FILL: Partial<Record<CellKind, string>> = {
  work: '#dcfce7',
  off: '#e2e8f0',
  vacation: '#dbeafe',
  leave: '#ede9fe',
  unavailable: '#ffedd5',
  conflict: '#fee2e2',
  group: BRAND_SOFT,
  total: '#f1f5f9',
}

export interface PngPage {
  name: string
  blob: Blob
  width: number
  height: number
}

const font = (px: number, bold: boolean) => `${bold ? 600 : 400} ${px}px ${FONT}`

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.moveTo(x + r, y)
  c.arcTo(x + w, y, x + w, y + h, r)
  c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r)
  c.arcTo(x, y, x + w, y, r)
  c.closePath()
}

function drawRow(c: CanvasRenderingContext2D, row: DocCell[], widths: number[], x0: number, y: number, h: number, head: boolean) {
  let x = x0
  let col = 0
  for (const cell of row) {
    const span = cell.colSpan ?? 1
    const w = widths.slice(col, col + span).reduce((a, b) => a + b, 0)
    let fill = head ? '#f1f5f9' : (cell.kind && FILL[cell.kind]) || '#ffffff'
    if (cell.emphasis === 'sunday') fill = BRAND_SOFT
    if (cell.emphasis === 'holiday') fill = BRAND
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
    c.strokeStyle = LINE
    c.lineWidth = 1
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)

    const bold = head || !!cell.bold || cell.kind === 'group'
    const px = PNG.font.body
    const measure = (t: string, p: number, b: boolean) => {
      c.font = font(p, b)
      return c.measureText(t).width
    }
    const lines = cell.text ? wrap(cell.text, w - 14, px, bold, measure).slice(0, 3) : []
    const blockH = lines.length * 19 + (cell.sub ? 15 : 0)
    let ty = y + (h - blockH) / 2 + 14
    const left = cell.align === 'left' || (!cell.align && !head)
    c.textAlign = left ? 'left' : 'center'
    c.textBaseline = 'alphabetic'
    const tx = left ? x + 8 : x + w / 2
    c.fillStyle = cell.kind === 'group' ? INK : TEXT
    c.font = font(px, bold)
    for (const ln of lines) {
      c.fillText(ln, tx, ty)
      ty += 19
    }
    if (cell.sub) {
      c.fillStyle = MUTED
      c.font = font(PNG.font.sub, false)
      c.fillText(cell.sub, tx, ty - 2)
    }
    x += w
    col += span
  }
}

function drawPage(doc: ExportDocument, plan: PngPagePlan, index: number, total: number): HTMLCanvasElement {
  const header = plan.first ? PNG.firstHeader : PNG.compactHeader
  const height = Math.ceil(header + plan.contentHeight + PNG.footer)
  const canvas = document.createElement('canvas')
  canvas.width = PNG.width * SCALE
  canvas.height = height * SCALE
  const c = canvas.getContext('2d') as CanvasRenderingContext2D
  c.scale(SCALE, SCALE)
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, PNG.width, height)
  const x0 = PNG.margin
  const W = PNG.width - 2 * PNG.margin

  if (plan.first) {
    c.fillStyle = INK
    roundRect(c, x0, 20, W, 62, 10)
    c.fill()
    let tx = x0 + 22
    if (doc.showLogo) {
      c.fillStyle = BRAND
      roundRect(c, x0 + 14, 31, 40, 40, 8)
      c.fill()
      c.fillStyle = INK
      c.font = font(18, true)
      c.textAlign = 'center'
      c.fillText('JB', x0 + 34, 58)
      tx = x0 + 70
    }
    c.textAlign = 'left'
    c.fillStyle = BRAND
    c.font = font(24, true)
    c.fillText(doc.company.toUpperCase(), tx, 52)
    c.fillStyle = '#ffffff'
    c.font = font(13, true)
    c.fillText(doc.title, tx, 70)
    // status
    c.font = font(13, true)
    const sw = c.measureText(doc.statusLabel).width + 28
    c.fillStyle = '#ffffff'
    roundRect(c, x0 + W - sw - 14, 38, sw, 28, 6)
    c.fill()
    c.fillStyle = INK
    c.textAlign = 'center'
    c.fillText(doc.statusLabel, x0 + W - sw / 2 - 14, 57)
    // informações
    const cw = W / doc.info.length
    doc.info.forEach((i, k) => {
      c.textAlign = 'left'
      c.fillStyle = MUTED
      c.font = font(11, false)
      c.fillText(i.label.toUpperCase(), x0 + k * cw, 100)
      c.fillStyle = TEXT
      c.font = font(16, true)
      c.fillText(i.value, x0 + k * cw, 122)
    })
  } else {
    c.textAlign = 'left'
    c.fillStyle = INK
    c.font = font(13, true)
    c.fillText(doc.company.toUpperCase(), x0, 30)
    c.fillStyle = MUTED
    c.font = font(13, false)
    c.fillText(`${doc.storeName} · ${doc.info.find((i) => i.label === 'Período')?.value ?? ''}`, x0 + c.measureText(doc.company.toUpperCase()).width + 24, 30)
    c.strokeStyle = LINE
    c.beginPath()
    c.moveTo(x0, 38)
    c.lineTo(x0 + W, 38)
    c.stroke()
  }

  let y = header
  for (const b of plan.blocks as Block[]) {
    if (b.type === 'heading') {
      c.fillStyle = BRAND
      roundRect(c, x0, y + 4, W, b.h - 10, 6)
      c.fill()
      c.fillStyle = INK
      c.textAlign = 'left'
      c.font = font(15, true)
      c.fillText(b.text.toUpperCase(), x0 + 12, y + b.h / 2 + 6)
    } else if (b.type === 'para') {
      c.fillStyle = TEXT
      c.textAlign = 'left'
      c.font = font(16, false)
      b.lines.forEach((ln, i) => c.fillText(ln, x0, y + 18 + i * 23))
    } else if (b.type === 'thead') {
      let yy = y
      for (const r of b.table.head) {
        const h = rowHeight(r, b.widths, (t, p, bo) => {
          c.font = font(p, bo)
          return c.measureText(t).width
        })
        drawRow(c, r, b.widths, x0, yy, h, true)
        yy += h
      }
    } else if (b.type === 'trow') {
      drawRow(c, b.row, b.widths, x0, y, b.h, false)
    }
    y += b.h
  }

  // marca d'água de rascunho
  if (!doc.isApproved) {
    c.save()
    c.globalAlpha = 0.07
    c.fillStyle = INK
    c.font = font(190, true)
    c.textAlign = 'center'
    c.translate(PNG.width / 2, height / 2)
    c.rotate(-0.5)
    c.fillText(doc.statusLabel, 0, 60)
    c.restore()
  }

  // rodapé
  let lx = x0
  const fy = height - 44
  c.font = font(12, false)
  c.textAlign = 'left'
  for (const l of doc.legend) {
    c.fillStyle = FILL[l.kind] ?? '#fff'
    c.fillRect(lx, fy - 11, 14, 14)
    c.strokeStyle = LINE
    c.strokeRect(lx + 0.5, fy - 10.5, 13, 13)
    c.fillStyle = TEXT
    c.fillText(l.label, lx + 20, fy)
    lx += 20 + c.measureText(l.label).width + 22
  }
  c.strokeStyle = LINE
  c.beginPath()
  c.moveTo(x0, height - 30)
  c.lineTo(x0 + W, height - 30)
  c.stroke()
  c.fillStyle = MUTED
  c.font = font(12, false)
  c.fillText([`Emitida em ${doc.issuedLabel}`, doc.versionLabel, doc.statusLabel, doc.approvedByLabel].filter(Boolean).join(' · '), x0, height - 12)
  c.textAlign = 'right'
  c.fillText(`Imagem ${index} de ${total}`, x0 + W, height - 12)
  return canvas
}

/** Gera uma ou mais imagens PNG (fundo branco, alta resolução) legíveis no celular. */
export async function renderPng(doc: ExportDocument): Promise<PngPage[]> {
  if ('fonts' in document) {
    await Promise.all([document.fonts.load(font(15, false)), document.fonts.load(font(15, true))]).catch(() => undefined)
  }
  const probe = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
  const measure: Measure = (t, p, b) => {
    probe.font = font(p, b)
    return probe.measureText(t).width
  }
  const plans = planPng(doc, measure)
  const out: PngPage[] = []
  for (let i = 0; i < plans.length; i++) {
    const canvas = drawPage(doc, plans[i] as PngPagePlan, i + 1, plans.length)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao gerar a imagem.'))), 'image/png'))
    out.push({ name: `${doc.fileBase}${plans.length > 1 ? `-${i + 1}` : ''}.png`, blob, width: canvas.width, height: canvas.height })
  }
  return out
}
