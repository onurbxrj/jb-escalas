import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Card } from '@/components/ui'
import type { Tone } from '@/components/ui'
import { addDays, eachDay } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import type { Deficit, Entry, GenerationStatus, Violation, Warning } from '@/domain/scheduling/types'
import type { CoverageCell } from '@/domain/validation/validateSchedule'
import { Legend, ScheduleGrid } from './ScheduleGrid'
import type { GridEmployee } from './ScheduleGrid'

const dm = (d: DateStr) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

export function ScheduleViewer(props: {
  employees: GridEmployee[]
  entries: Entry[]
  rangeStart: DateStr
  rangeEnd: DateStr
  periodStart: DateStr
  periodEnd: DateStr
  conflicts: Violation[]
  coverage: CoverageCell[]
  deficits: Deficit[]
  onCell?: (employeeId: string, date: DateStr) => void
  selected?: { employeeId: string; date: DateStr } | null
}) {
  const [view, setView] = useState<'semana' | 'mes'>('semana')
  const [week, setWeek] = useState(0)
  const weeks = Math.max(1, Math.round((eachDay(props.rangeStart, props.rangeEnd).length) / 7))
  useEffect(() => setWeek((w) => Math.min(w, weeks - 1)), [weeks])
  const days = view === 'mes' ? eachDay(props.rangeStart, props.rangeEnd) : eachDay(addDays(props.rangeStart, week * 7), addDays(props.rangeStart, week * 7 + 6))

  return (
    <div className="space-y-2">
      <div className="no-print flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Visualização" className="inline-flex overflow-hidden rounded-md border border-slate-300">
          {(['semana', 'mes'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`px-3 py-1.5 text-sm ${view === v ? 'bg-ink text-white' : 'bg-white'}`}>
              {v === 'semana' ? 'Semanal' : 'Mensal'}
            </button>
          ))}
        </div>
        {view === 'semana' && (
          <div className="flex items-center gap-1 text-sm">
            <Button aria-label="Semana anterior" className="min-h-8 px-2 py-1" disabled={week === 0} onClick={() => setWeek(week - 1)}><ChevronLeft className="size-4" /></Button>
            <span aria-live="polite">Semana {week + 1} de {weeks} ({dm(days[0] as DateStr)} a {dm(days[6] as DateStr)})</span>
            <Button aria-label="Próxima semana" className="min-h-8 px-2 py-1" disabled={week >= weeks - 1} onClick={() => setWeek(week + 1)}><ChevronRight className="size-4" /></Button>
          </div>
        )}
      </div>
      <ScheduleGrid {...props} days={days} />
      <Legend />
      {props.rangeStart !== props.periodStart || props.rangeEnd !== props.periodEnd ? (
        <p className="text-xs text-muted">Dias esmaecidos estão fora do período escolhido: a escala é gerada em semanas completas para validar a transição entre semanas e meses.</p>
      ) : null}
    </div>
  )
}

export const GENERATION_LABEL: Record<GenerationStatus, { label: string; tone: Tone }> = {
  viavel: { label: 'Viável — cobertura atendida', tone: 'ok' },
  deficit_operacional: { label: 'Escala válida com déficit operacional', tone: 'warn' },
  inviavel_comprovado: { label: 'Inviável (comprovado)', tone: 'danger' },
  nao_encontrada_no_limite: { label: 'Solução não encontrada no limite de busca', tone: 'warn' },
  config_invalida: { label: 'Configuração insuficiente ou inválida', tone: 'danger' },
}

export function DiagnosticsPanel({
  conflicts,
  deficits,
  warnings,
  diagnostics = [],
  names,
  label,
}: {
  conflicts: Violation[]
  deficits: Deficit[]
  warnings: Warning[]
  diagnostics?: string[]
  names: { shift: (id: string) => string; dept: (id: string) => string }
  label: (d: DateStr) => string
}) {
  const none = conflicts.length === 0 && deficits.length === 0 && warnings.length === 0 && diagnostics.length === 0
  return (
    <Card className="no-print">
      <h2 className="mb-2 font-semibold">Diagnóstico</h2>
      {none && <p className="text-sm text-ok">Nenhum conflito, déficit ou aviso.</p>}
      {diagnostics.length > 0 && (
        <ul className="mb-2 list-disc space-y-1 pl-5 text-sm">{diagnostics.map((d) => <li key={d}>{d}</li>)}</ul>
      )}
      {conflicts.length > 0 && (
        <div className="mb-2">
          <p className="mb-1 flex items-center gap-2 text-sm font-medium text-danger">Violações obrigatórias <Badge tone="danger">{conflicts.length}</Badge></p>
          <ul className="max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-sm">{conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
        </div>
      )}
      {deficits.length > 0 && (
        <div className="mb-2">
          <p className="mb-1 flex items-center gap-2 text-sm font-medium text-warn">Déficit de cobertura <Badge tone="warn">{deficits.reduce((s, d) => s + d.missing, 0)}</Badge></p>
          <ul className="max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-sm">
            {deficits.map((d, i) => (
              <li key={i}>{label(d.date)}: {names.dept(d.departmentId)}, turno {names.shift(d.shiftId)} — faltam {d.missing} (necessário {d.required}, alocado {d.assigned}).</li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div>
          <p className="mb-1 text-sm font-medium">Avisos</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm">{warnings.map((w, i) => <li key={i}>{w.message}</li>)}</ul>
        </div>
      )}
    </Card>
  )
}
