import { dm, eachDay, weekdayMon0 } from '../calculations/dates'
import { filterDataset } from './build'
import type { ExportDataset, ExportOptions } from './types'
import { statusUpper } from '../scheduling/labels'

const WD = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

/** 420 -> "07h"; 984 -> "16h24". */
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}h${m % 60 === 0 ? '' : String(m % 60).padStart(2, '0')}`

/** Texto formatado para colar no WhatsApp (sem integração com API). */
export function buildWhatsAppText(ds: ExportDataset, o: ExportOptions): string {
  const f = filterDataset(ds, o)
  const days = eachDay(o.from, o.to)
  const multi = days.length > 7
  const lines = ['ESCALA DE TRABALHO', ds.storeName, `Período: ${dm(o.from)} a ${dm(o.to)}`]
  if (ds.status !== 'aprovada') lines.push(`⚠ ${statusUpper(ds.status)} — sujeita a alteração`)
  lines.push('')
  for (const emp of f.employees) {
    lines.push(`Funcionário: ${emp.name}`)
    for (const d of days) {
      const e = f.entries.find((x) => x.employeeId === emp.id && x.date === d)
      const label = WD[weekdayMon0(d)] + (multi ? ` ${dm(d)}` : '')
      let what = '—'
      if (e?.kind === 'trabalho' && e.start !== undefined && e.end !== undefined) what = `${hm(e.start)} às ${hm(e.end)}`
      else if (e?.kind === 'folga') what = 'FOLGA'
      else if (e?.kind === 'ferias') what = 'FÉRIAS'
      else if (e?.kind === 'afastamento') what = 'AFASTADO'
      else if (e?.kind === 'indisponivel') what = 'INDISPONÍVEL'
      else if (e?.kind === 'outra_loja') what = `EM OUTRA LOJA${e.note ? ` (${e.note})` : ''}`
      lines.push(`${label}: ${what}`)
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}
