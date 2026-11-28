import { eachDay, WEEKDAY_SHORT, weekdayMon0 } from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import { formatHHMM } from '../calculations/time'
import type { Entry } from './types'

export const dmy = (d: DateStr) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const dm = (d: DateStr) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** Texto da célula: informação nunca depende só da cor. */
export function cellLabel(e: Entry | undefined): string {
  if (!e) return '—'
  switch (e.kind) {
    case 'trabalho':
      return e.start !== undefined && e.end !== undefined ? `${formatHHMM(e.start)}–${formatHHMM(e.end)}` : 'Trabalho'
    case 'folga':
      return 'Folga'
    case 'ferias':
      return 'Férias'
    case 'afastamento':
      return 'Afastamento'
    case 'indisponivel':
      return 'Indisponível'
  }
}

export interface DocInput {
  company: string
  storeName: string
  periodStart: DateStr
  periodEnd: DateStr
  version: number
  issuedAt: DateStr
  approvedBy: string | null
  employees: { id: string; name: string; department: string }[]
  entries: Entry[]
}

export interface PrintModel {
  title: string
  storeName: string
  periodLabel: string
  versionLabel: string
  issuedLabel: string
  approvedByLabel: string
  legend: { label: string; className: string }[]
  days: { date: DateStr; weekday: string; label: string }[]
  rows: { name: string; department: string; cells: string[] }[]
}

/** Modelo do documento impresso. Só nome, setor e horários: nada de dados pessoais. */
export function buildPrintModel(i: DocInput): PrintModel {
  const days = eachDay(i.periodStart, i.periodEnd)
  return {
    title: `${i.company} — Escala de trabalho`,
    storeName: i.storeName,
    periodLabel: `${dmy(i.periodStart)} a ${dmy(i.periodEnd)}`,
    versionLabel: `Versão ${i.version}`,
    issuedLabel: dmy(i.issuedAt),
    approvedByLabel: i.approvedBy ? `Aprovada por: ${i.approvedBy}` : 'Rascunho — sem aprovação',
    legend: [
      { label: 'Trabalho', className: 'bg-green-100' },
      { label: 'Folga', className: 'bg-slate-200' },
      { label: 'Férias', className: 'bg-blue-100' },
      { label: 'Afastamento', className: 'bg-purple-100' },
      { label: 'Indisponível', className: 'bg-amber-100' },
    ],
    days: days.map((d) => ({ date: d, weekday: WEEKDAY_SHORT[weekdayMon0(d)] as string, label: dm(d) })),
    rows: i.employees.map((emp) => ({
      name: emp.name,
      department: emp.department,
      cells: days.map((d) => cellLabel(i.entries.find((e) => e.employeeId === emp.id && e.date === d))),
    })),
  }
}

/** Resumo em texto para colar no WhatsApp (sem integração com API). */
export function buildWhatsAppSummary(i: DocInput): string {
  const days = eachDay(i.periodStart, i.periodEnd)
  const lines = [`*${i.storeName}*`, `Escala ${dm(i.periodStart)} a ${dm(i.periodEnd)} (v${i.version})`, '']
  for (const emp of i.employees) {
    lines.push(`*${emp.name}*`)
    lines.push(
      days
        .map((d) => `${WEEKDAY_SHORT[weekdayMon0(d)]} ${cellLabel(i.entries.find((e) => e.employeeId === emp.id && e.date === d))}`)
        .join(' | '),
    )
    lines.push('')
  }
  return lines.join('\n').trim()
}
