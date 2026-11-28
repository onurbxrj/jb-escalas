import type { DateStr } from '../calculations/dates'
import type { Deficit, Entry, Violation, Warning } from '../scheduling/types'
import type { CoverageCell } from '../validation/validateSchedule'

export type ExportModelId = 'semanal' | 'mensal' | 'detalhado' | 'individual' | 'gerencial'
export type ExportFormat = 'pdf' | 'xlsx' | 'png' | 'print' | 'whatsapp'
export type Paper = 'a4' | 'a3'
export type Orientation = 'landscape' | 'portrait'

/** Dados já carregados da escala (nada de dados pessoais além do nome e da função). */
export interface ExportDataset {
  company: string
  storeName: string
  scheduleStart: DateStr
  scheduleEnd: DateStr
  version: number
  /** status bruto do banco: rascunho | em_revisao | aprovada | substituida | cancelada */
  status: string
  approvedBy: string | null
  issuedAt: DateStr
  employees: { id: string; name: string; role: string; department: string; weeklyMinutes: number }[]
  entries: Entry[]
  /** necessário x alocado por dia/setor/turno (já calculado pelo validador) */
  coverage: CoverageCell[]
  deficits: Deficit[]
  conflicts: Violation[]
  warnings: Warning[]
  holidays: { date: DateStr; name: string }[]
  /** nomes para exibição */
  names: { department: Record<string, string>; shift: Record<string, string> }
}

export interface ExportOptions {
  model: ExportModelId
  format: ExportFormat
  paper: Paper
  orientation: Orientation
  /** nome do setor ou 'all' */
  department: string
  /** vazio = todos (do setor escolhido) */
  employeeIds: string[]
  showBreaks: boolean
  showTotals: boolean
  groupByDept: boolean
  showLogo: boolean
  from: DateStr
  to: DateStr
  /** limite de colunas de dia por bloco no modelo mensal (usado na imagem, para manter legibilidade) */
  maxDayColumns?: number
}

export type CellKind = 'work' | 'off' | 'vacation' | 'leave' | 'unavailable' | 'empty' | 'conflict' | 'group' | 'total'

export interface DocCell {
  text: string
  /** segunda linha, menor (ex.: intervalo) */
  sub?: string
  kind?: CellKind
  bold?: boolean
  align?: 'left' | 'center' | 'right'
  colSpan?: number
  /** destaque de cabeçalho de coluna */
  emphasis?: 'sunday' | 'holiday'
}

export interface DocTable {
  title?: string
  head: DocCell[][]
  body: DocCell[][]
  /** pesos relativos de largura por coluna */
  weights: number[]
  /** quantidade de colunas à esquerda que ficam fixas (nomes) */
  fixedCols: number
}

export interface DocSection {
  heading?: string
  paragraphs?: string[]
  tables: DocTable[]
  pageBreakBefore?: boolean
}

export interface DocLegendItem {
  label: string
  kind: CellKind
}

export interface ExportDocument {
  model: ExportModelId
  title: string
  company: string
  storeName: string
  /** pares rótulo/valor mostrados no cabeçalho (Unidade, Período, Setor, Regime…) */
  info: { label: string; value: string }[]
  sections: DocSection[]
  legend: DocLegendItem[]
  statusLabel: string
  isApproved: boolean
  versionLabel: string
  issuedLabel: string
  approvedByLabel: string | null
  showLogo: boolean
  fileBase: string
  paper: Paper
  orientation: Orientation
}

export const STATUS_LABEL: Record<string, string> = {
  rascunho: 'RASCUNHO',
  em_revisao: 'EM REVISÃO',
  aprovada: 'APROVADA',
  substituida: 'SUBSTITUÍDA',
  cancelada: 'CANCELADA',
}
