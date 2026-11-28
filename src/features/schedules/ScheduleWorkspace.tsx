import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCallback, useMemo, useState } from 'react'
import { Button, IconButton, Segmented, Select } from '@/components/ui'
import { WEEKDAY_SHORT, eachDay, weekdayMon0 } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { computeImpact, coverageSummary } from '@/domain/scheduling/insights'
import type { Entry, ScheduleContext } from '@/domain/scheduling/types'
import type { ValidationResult } from '@/domain/validation/validateSchedule'
import { CellDrawer } from './CellDrawer'
import type { ApplyOptions } from './CellDrawer'
import { CoveragePanel } from './CoveragePanel'
import { Legend, ScheduleGrid } from './ScheduleGrid'
import type { Density, GridEmployee } from './ScheduleGrid'

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const dm = (d: DateStr) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

export interface WorkspaceProps {
  employees: GridEmployee[]
  entries: Entry[]
  ctx: ScheduleContext
  validation: ValidationResult
  rangeStart: DateStr
  rangeEnd: DateStr
  periodStart: DateStr
  periodEnd: DateStr
  today: DateStr
  holidays: Map<DateStr, string>
  deptName: (id: string) => string
  storeName?: string
  /** quando informado, a loja vira um seletor (troca para a escala vigente da loja escolhida) */
  storeSelect?: { value: string; options: { id: string; name: string }[]; onChange: (id: string) => void }
  /** botões à direita da barra (exportar, gerar…) */
  actions?: ReactNode
  /** quando informado, as células podem ser editadas */
  edit?: {
    onApply: (e: Entry, o: ApplyOptions) => void
    onSwap: (employeeId: string, date: DateStr, otherId: string) => void
  }
  dirtyKeys?: Set<string>
}

export function ScheduleWorkspace(p: WorkspaceProps) {
  const allDays = useMemo(() => eachDay(p.rangeStart, p.rangeEnd), [p.rangeStart, p.rangeEnd])
  const weeks = Math.max(1, Math.ceil(allDays.length / 7))
  const startWeek = Math.max(0, Math.min(weeks - 1, Math.floor(allDays.indexOf(p.today) / 7)))
  const [view, setView] = useState<'semana' | 'mes'>('semana')
  const [week, setWeek] = useState(startWeek)
  const [density, setDensity] = useState<Density>('compact')
  const [deptF, setDeptF] = useState('all')
  const [empF, setEmpF] = useState('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<{ employeeId: string; date: DateStr } | null>(null)
  const [dayDetail, setDayDetail] = useState<DateStr | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const days = view === 'mes' ? allDays : allDays.slice(week * 7, week * 7 + 7)
  const first = days[0] as DateStr
  const last = days[days.length - 1] as DateStr

  const shiftNames = useMemo(() => new Map(p.ctx.shifts.map((s) => [s.id, s.name])), [p.ctx.shifts])
  const departments = useMemo(() => [...new Set(p.employees.map((e) => e.department))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [p.employees])
  const filtered = useMemo(
    () => p.employees.filter((e) => (deptF === 'all' || e.department === deptF) && (empF === 'all' || e.id === empF)),
    [p.employees, deptF, empF],
  )
  const summary = useMemo(() => coverageSummary(p.ctx, p.entries, days), [p.ctx, p.entries, days])
  const deficitByDate = useMemo(() => new Map(summary.days.filter((d) => d.missing > 0).map((d) => [d.date, d.missing])), [summary])
  const shownSummary = useMemo(
    () => (deptF === 'all' ? summary : { ...summary, days: summary.days.map((d) => ({ ...d, byDepartment: d.byDepartment.filter((x) => p.deptName(x.departmentId) === deptF) })) }),
    [summary, deptF, p],
  )

  const toggleDept = useCallback((d: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n }), [])
  const preview = useCallback((candidate: Entry) => computeImpact(p.ctx, p.entries, { rangeStart: p.rangeStart, rangeEnd: p.rangeEnd }, candidate), [p.ctx, p.entries, p.rangeStart, p.rangeEnd])

  const month = MONTHS[Number(p.periodStart.slice(5, 7)) - 1]?.replace(/^./, (c) => c.toUpperCase())
  const periodLabel = view === 'semana' ? `${WEEKDAY_SHORT[weekdayMon0(first)]} ${dm(first)} a ${WEEKDAY_SHORT[weekdayMon0(last)]} ${dm(last)}` : `${month} de ${p.periodStart.slice(0, 4)}`
  const selectedEntry = selected ? p.entries.find((e) => e.employeeId === selected.employeeId && e.date === selected.date) : undefined

  return (
    <div className="space-y-4">
      {/* barra de ferramentas */}
      <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-white p-3">
        {p.storeSelect ? (
          <Select aria-label="Loja" className="w-auto! max-w-[240px] font-medium" value={p.storeSelect.value} onChange={(e) => p.storeSelect?.onChange(e.target.value)}>
            {p.storeSelect.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        ) : (
          p.storeName && <span className="rounded-control bg-surface-2 px-2 py-1 text-body font-medium">{p.storeName}</span>
        )}
        <div className="flex items-center gap-1" role="group" aria-label="Navegação de período">
          <IconButton label="Período anterior" className="size-9" disabled={view === 'mes' || week === 0} onClick={() => setWeek(week - 1)}>
            <ChevronLeft className="size-4" aria-hidden />
          </IconButton>
          <span className="num min-w-[150px] text-center text-body font-semibold" aria-live="polite">{periodLabel}</span>
          <IconButton label="Próximo período" className="size-9" disabled={view === 'mes' || week >= weeks - 1} onClick={() => setWeek(week + 1)}>
            <ChevronRight className="size-4" aria-hidden />
          </IconButton>
          {view === 'semana' && p.today >= p.rangeStart && p.today <= p.rangeEnd && (
            <Button size="sm" onClick={() => setWeek(startWeek)}>Hoje</Button>
          )}
        </div>
        <Segmented label="Visualização" value={view} onChange={setView} options={[{ value: 'semana', label: 'Semanal' }, { value: 'mes', label: 'Mensal' }]} />
        <Segmented label="Densidade" value={density} onChange={setDensity} options={[{ value: 'compact', label: 'Compacto' }, { value: 'detailed', label: 'Detalhado' }]} />
        <Button size="sm" className="sm:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
          Filtros{deptF !== 'all' || empF !== 'all' ? ' (ativos)' : ''}
        </Button>
        <div className={filtersOpen ? 'flex w-full flex-wrap gap-2' : 'hidden gap-2 sm:flex sm:flex-wrap'}>
        <Select aria-label="Filtrar por setor" className="w-auto!" value={deptF} onChange={(e) => { setDeptF(e.target.value); setEmpF('all') }}>
          <option value="all">Todos os setores</option>
          {departments.map((d) => <option key={d} value={d}>{d}</option>)}
        </Select>
        <Select aria-label="Filtrar por funcionário" className="w-auto! max-w-[220px]" value={empF} onChange={(e) => setEmpF(e.target.value)}>
          <option value="all">Todos os funcionários</option>
          {p.employees.filter((e) => deptF === 'all' || e.department === deptF).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </Select>
        </div>
        {p.actions && <div className="ml-auto flex flex-wrap items-center gap-2">{p.actions}</div>}
      </div>

      <ScheduleGrid
        employees={filtered}
        entries={p.entries}
        days={days}
        periodStart={p.periodStart}
        periodEnd={p.periodEnd}
        conflicts={p.validation.conflicts}
        holidays={p.holidays}
        today={p.today}
        density={density}
        deficitByDate={deficitByDate}
        collapsed={collapsed}
        onToggleDept={toggleDept}
        shiftNames={shiftNames}
        onCell={p.edit ? (employeeId, date) => setSelected({ employeeId, date }) : undefined}
        selected={selected}
        dirtyKeys={p.dirtyKeys}
        onDayClick={(d) => setDayDetail(d)}
      />
      <div className="space-y-1">
        <Legend />
        {(p.rangeStart !== p.periodStart || p.rangeEnd !== p.periodEnd) && (
          <p className="text-caption text-muted-strong">Dias esmaecidos estão fora do período escolhido: a escala é gerada em semanas completas para validar a transição entre semanas e meses.</p>
        )}
        {p.edit && <p className="text-caption text-muted-strong">Clique em uma célula para editar. Um ponto escuro indica alteração ainda não salva.</p>}
      </div>

      <CoveragePanel summary={shownSummary} deptName={p.deptName} shiftName={(id) => shiftNames.get(id) ?? id} selectedDay={dayDetail} onSelectDay={setDayDetail} />

      {p.edit && selected && selectedEntry && (
        <CellDrawer
          key={`${selected.employeeId}${selected.date}`}
          open
          employeeName={p.employees.find((e) => e.id === selected.employeeId)?.name ?? ''}
          date={selected.date}
          entry={selectedEntry}
          shifts={p.ctx.shifts}
          others={p.employees.filter((e) => e.id !== selected.employeeId && ['trabalho', 'folga'].includes(p.entries.find((x) => x.employeeId === e.id && x.date === selected.date)?.kind ?? ''))}
          preview={preview}
          onApply={(e, o) => { p.edit?.onApply(e, o); setSelected(null) }}
          onSwap={(other) => { p.edit?.onSwap(selected.employeeId, selected.date, other); setSelected(null) }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
