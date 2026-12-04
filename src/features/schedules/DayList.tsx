import { AlertTriangle, ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { WEEKDAY_LABELS, WEEKDAY_SHORT, weekdayMon0, dm } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { formatHHMM } from '@/domain/calculations/time'
import type { Entry, Violation } from '@/domain/scheduling/types'
import type { GridEmployee } from './ScheduleGrid'

const KIND_LABEL: Record<Entry['kind'], string> = { trabalho: 'Trabalho', folga: 'Folga', ferias: 'Férias', afastamento: 'Afastamento', indisponivel: 'Indisponível', outra_loja: 'Em outra loja' }

/** Escala no celular: um dia por vez, com quem trabalha primeiro (por entrada) e quem está fora depois. */
export function DayList({
  employees,
  entries,
  days,
  day,
  onDay,
  conflicts,
  holidays,
  today,
  deficitByDate,
  peakByDate,
  shiftNames,
  shiftBars,
  dirtyKeys,
  onCell,
  postLabel,
}: {
  employees: GridEmployee[]
  entries: Entry[]
  days: DateStr[]
  day: DateStr
  onDay: (d: DateStr) => void
  conflicts: Violation[]
  holidays: Map<DateStr, string>
  today: DateStr
  deficitByDate: Map<DateStr, number>
  peakByDate: Map<DateStr, number>
  shiftNames: Map<string, string>
  shiftBars: Map<string, string>
  dirtyKeys?: Set<string>
  onCell?: (employeeId: string, date: DateStr) => void
  postLabel?: (e: Entry) => string | undefined
}) {
  const rows = useMemo(() => {
    const byEmployee = new Map(entries.filter((e) => e.date === day).map((e) => [e.employeeId, e]))
    return employees
      .map((employee) => ({ employee, entry: byEmployee.get(employee.id) }))
      .sort(
        (a, b) =>
          Number(b.entry?.kind === 'trabalho') - Number(a.entry?.kind === 'trabalho') ||
          (a.entry?.start ?? 0) - (b.entry?.start ?? 0) ||
          a.employee.name.localeCompare(b.employee.name, 'pt-BR'),
      )
  }, [employees, entries, day])
  const working = rows.filter((r) => r.entry?.kind === 'trabalho').length
  const missing = deficitByDate.get(day) ?? 0
  const peak = peakByDate.get(day)
  const hol = holidays.get(day)

  return (
    <div className="rounded-card border border-line bg-white shadow-card">
      <div className="flex gap-2 overflow-x-auto border-b border-line p-3" role="group" aria-label="Dia da escala">
        {days.map((d) => {
          const alert = (deficitByDate.get(d) ?? 0) > 0 || (peakByDate.get(d) ?? 0) > 0 || conflicts.some((c) => c.date === d)
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === day}
              onClick={() => onDay(d)}
              className={`flex min-h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-control border px-2 ${d === day ? 'border-ink bg-ink text-white' : weekdayMon0(d) === 6 ? 'border-line bg-brand-soft' : 'border-line'}`}
            >
              <span className="text-caption uppercase">{WEEKDAY_SHORT[weekdayMon0(d)]}</span>{' '}
              <span className="num flex items-center gap-1 text-body font-bold">
                {dm(d)}
                {alert && <AlertTriangle className="size-3" aria-label="com pendência" />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 text-body">
        <h3 className="font-semibold">{WEEKDAY_LABELS[weekdayMon0(day)]}, {dm(day)}{day === today && ' · hoje'}</h3>
        <span className="text-muted-strong">{working} de {rows.length} trabalhando</span>
        {hol && <span className="font-medium">Feriado: {hol}</span>}
        {missing > 0 && <span className="font-semibold text-warn-fg">Déficit {missing}</span>}
        {peak !== undefined && <span className={`font-semibold ${peak > 0 ? 'text-warn-fg' : 'text-info-fg'}`}>{peak > 0 ? `Pico: faltam ${peak}` : 'Pico atendido'}</span>}
      </div>
      <ul aria-label={`Equipe em ${dm(day)}`}>
        {rows.map(({ employee, entry }) => {
          const mine = conflicts.filter((c) => c.employeeId === employee.id && c.date === day)
          const isWork = entry?.kind === 'trabalho'
          const shift = entry?.shiftId ? shiftNames.get(entry.shiftId) : undefined
          const content = (
            <>
              <span aria-hidden className={`w-1 shrink-0 self-stretch rounded-full ${isWork ? ((entry.shiftId && shiftBars.get(entry.shiftId)) || 'bg-line-strong') : 'bg-transparent'}`} />
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-body font-medium">{employee.name}</span>{' '}
                <span className="block truncate text-caption text-muted-strong">{employee.role} · {employee.department}</span>{' '}
                {mine.map((c, i) => <span key={i} className="mt-1 flex items-start gap-1 text-caption text-danger-fg"><AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden /> {c.message}</span>)}
              </span>
              <span className="shrink-0 text-right">
                <span className={`num block text-body ${isWork ? 'font-semibold' : 'text-muted-strong'}`}>
                  {isWork && entry.start !== undefined && entry.end !== undefined ? `${formatHHMM(entry.start)}–${formatHHMM(entry.end)}` : entry ? KIND_LABEL[entry.kind] : 'Sem lançamento'}
                </span>{' '}
                <span className="block text-caption text-muted-strong">{[isWork ? postLabel?.(entry) : undefined, isWork ? shift : entry?.kind === 'outra_loja' ? entry.note : undefined, dirtyKeys?.has(`${employee.id}|${day}`) ? 'não salvo' : undefined].filter(Boolean).join(' · ')}</span>
              </span>
              {onCell && <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />}
            </>
          )
          const cls = 'flex min-h-14 w-full items-center gap-3 px-3 py-2'
          return (
            <li key={employee.id} className="border-b border-line last:border-b-0">
              {onCell && entry ? (
                <button type="button" className={`${cls} active:bg-surface-2`} onClick={() => onCell(employee.id, day)}>{content}</button>
              ) : (
                <div className={cls}>{content}</div>
              )}
            </li>
          )
        })}
        {rows.length === 0 && <li className="p-6 text-center text-body text-muted-strong">Nenhum funcionário corresponde aos filtros.</li>}
      </ul>
    </div>
  )
}
