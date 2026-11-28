import { AlertTriangle } from 'lucide-react'
import { WEEKDAY_SHORT, weekdayMon0 } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { formatDuration } from '@/domain/calculations/time'
import { cellLabel } from '@/domain/scheduling/documents'
import type { Deficit, Entry, Violation } from '@/domain/scheduling/types'
import type { CoverageCell } from '@/domain/validation/validateSchedule'

export interface GridEmployee {
  id: string
  name: string
  department: string
}

const KIND_STYLE: Record<Entry['kind'], string> = {
  trabalho: 'bg-green-100 text-green-900',
  folga: 'bg-slate-200 text-slate-700',
  ferias: 'bg-blue-100 text-blue-900',
  afastamento: 'bg-purple-100 text-purple-900',
  indisponivel: 'bg-amber-100 text-amber-900',
}

const net = (e: Entry) => (e.kind === 'trabalho' && e.start !== undefined && e.end !== undefined ? e.end - e.start - (e.breakMinutes ?? 0) : 0)

export function ScheduleGrid({
  employees,
  entries,
  days,
  periodStart,
  periodEnd,
  conflicts,
  coverage,
  deficits,
  onCell,
  selected,
}: {
  employees: GridEmployee[]
  entries: Entry[]
  days: DateStr[]
  periodStart: DateStr
  periodEnd: DateStr
  conflicts: Violation[]
  coverage: CoverageCell[]
  deficits: Deficit[]
  onCell?: (employeeId: string, date: DateStr) => void
  selected?: { employeeId: string; date: DateStr } | null
}) {
  const entryMap = new Map(entries.map((e) => [`${e.employeeId}|${e.date}`, e]))
  const conflictAt = (id: string, d: DateStr) => conflicts.filter((c) => c.employeeId === id && c.date === d)
  // conflitos semanais (data = segunda) marcam a coluna do funcionário na semana
  const weekConflicts = (id: string) => conflicts.filter((c) => c.employeeId === id && !!c.date && weekdayMon0(c.date) === 0 && days.includes(c.date) && ['DIAS_SEMANA', 'HORAS_SEMANA', 'FOLGAS_NAO_CONSECUTIVAS', 'SEM_REGRA'].includes(c.code))

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-max border-collapse text-xs" aria-label="Escala de trabalho">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left">Funcionário</th>
            {days.map((d) => (
              <th key={d} className={`border-b border-slate-200 px-2 py-2 text-center ${d < periodStart || d > periodEnd ? 'bg-slate-100 text-slate-400' : 'bg-slate-50'} ${weekdayMon0(d) === 6 ? 'text-danger' : ''}`}>
                <div>{WEEKDAY_SHORT[weekdayMon0(d)]}</div>
                <div className="font-normal">{d.slice(8, 10)}/{d.slice(5, 7)}</div>
              </th>
            ))}
            <th className="border-b border-l border-slate-200 bg-slate-50 px-2 py-2 text-center">Horas</th>
          </tr>
        </thead>
        <tbody>
          {employees.map((emp) => {
            const total = days.reduce((s, d) => s + net(entryMap.get(`${emp.id}|${d}`) ?? ({ kind: 'folga' } as Entry)), 0)
            const wk = weekConflicts(emp.id)
            return (
              <tr key={emp.id}>
                <th scope="row" className="sticky left-0 z-10 whitespace-nowrap border-b border-r border-slate-200 bg-white px-2 py-1 text-left font-medium">
                  {emp.name}
                  <span className="block text-[10px] font-normal text-muted">{emp.department}</span>
                </th>
                {days.map((d) => {
                  const e = entryMap.get(`${emp.id}|${d}`)
                  const cs = conflictAt(emp.id, d)
                  const isSel = selected?.employeeId === emp.id && selected.date === d
                  const label = cellLabel(e)
                  const cls = `${e ? KIND_STYLE[e.kind] : 'bg-white'} ${cs.length ? 'outline outline-2 -outline-offset-2 outline-danger' : ''} ${isSel ? 'ring-2 ring-ink' : ''} ${d < periodStart || d > periodEnd ? 'opacity-60' : ''}`
                  return (
                    <td key={d} className={`border-b border-slate-100 p-0 text-center ${cls}`}>
                      {onCell ? (
                        <button
                          type="button"
                          onClick={() => onCell(emp.id, d)}
                          className="flex min-h-9 w-full items-center justify-center gap-1 whitespace-nowrap px-1.5 py-1 hover:brightness-95"
                          aria-label={`${emp.name}, ${d.slice(8, 10)}/${d.slice(5, 7)}: ${label}${cs.length ? ` — conflito: ${cs.map((c) => c.message).join(' ')}` : ''}`}
                          title={cs.map((c) => c.message).join('\n') || undefined}
                        >
                          {cs.length > 0 && <AlertTriangle className="size-3 text-danger" aria-hidden />}
                          {label}
                        </button>
                      ) : (
                        <span className="flex min-h-9 items-center justify-center gap-1 whitespace-nowrap px-1.5">
                          {cs.length > 0 && <AlertTriangle className="size-3 text-danger" aria-hidden />}
                          {label}
                        </span>
                      )}
                    </td>
                  )
                })}
                <td className={`border-b border-l border-slate-200 px-2 text-center font-semibold ${wk.length ? 'text-danger' : ''}`} title={wk.map((c) => c.message).join('\n') || undefined}>
                  {wk.length > 0 && <AlertTriangle className="mr-1 inline size-3" aria-label="Conflito semanal" />}
                  {formatDuration(total)}
                </td>
              </tr>
            )
          })}
          <tr className="bg-slate-50 font-medium">
            <th scope="row" className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-2 py-1 text-left">Cobertura (alocados/necessários)</th>
            {days.map((d) => {
              const required = coverage.filter((c) => c.date === d).reduce((s, c) => s + c.required, 0)
              const assigned = coverage.filter((c) => c.date === d).reduce((s, c) => s + c.assigned, 0)
              const miss = deficits.filter((x) => x.date === d).reduce((s, x) => s + x.missing, 0)
              return (
                <td key={d} className={`px-1 py-1 text-center ${miss > 0 ? 'bg-amber-100 text-amber-900' : ''}`} title={miss > 0 ? `Faltam ${miss} funcionário(s)` : undefined}>
                  {required === 0 ? '—' : `${assigned}/${required}`}
                  {miss > 0 && <span className="block text-[10px]">Déficit {miss}</span>}
                </td>
              )
            })}
            <td className="border-l border-slate-200" />
          </tr>
        </tbody>
      </table>
    </div>
  )
}

export function Legend() {
  const items: [string, string][] = [
    ['bg-green-100', 'Trabalho (horário)'],
    ['bg-slate-200', 'Folga'],
    ['bg-blue-100', 'Férias'],
    ['bg-purple-100', 'Afastamento'],
    ['bg-amber-100', 'Indisponível / alerta operacional (Déficit)'],
  ]
  return (
    <ul className="flex flex-wrap gap-3 text-xs" aria-label="Legenda">
      {items.map(([c, l]) => (
        <li key={l} className="flex items-center gap-1">
          <span className={`inline-block size-3 rounded border border-slate-300 ${c}`} /> {l}
        </li>
      ))}
      <li className="flex items-center gap-1">
        <span className="inline-flex size-3 items-center justify-center rounded border-2 border-danger" /> <AlertTriangle className="size-3 text-danger" aria-hidden /> Conflito
      </li>
    </ul>
  )
}
