import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useCallback, useMemo, useState } from 'react'
import { Button, IconButton, Segmented, Select, useToast } from '@/components/ui'
import { WEEKDAY_LABELS, WEEKDAY_SHORT, addDays, eachDay, startOfWeek, weekdayMon0, dm } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { computeImpact, coverageSummary } from '@/domain/scheduling/insights'
import { formatDuration } from '@/domain/calculations/time'
import { isMovable, paintCell, swapCells } from '@/domain/scheduling/manual'
import type { CellRef } from '@/domain/scheduling/manual'
import { postsOf } from '@/domain/scheduling/posts'
import type { Entry, ScheduleContext } from '@/domain/scheduling/types'
import type { ValidationResult } from '@/domain/validation/validateSchedule'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { BrushBar } from './BrushBar'
import { CellDrawer } from './CellDrawer'
import type { ApplyOptions } from './CellDrawer'
import { CoveragePanel } from './CoveragePanel'
import { DayList } from './DayList'
import { Legend, SHIFT_BAR, ScheduleGrid } from './ScheduleGrid'
import type { Density, GridEmployee } from './ScheduleGrid'

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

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
  /** nome da função (para mostrar a função do dia do folguista) */
  roleName?: (id: string) => string
  storeName?: string
  /** quando informado, a loja vira um seletor (troca para a escala vigente da loja escolhida) */
  storeSelect?: { value: string; options: { id: string; name: string }[]; onChange: (id: string) => void }
  /** botões à direita da barra (exportar, gerar…) */
  actions?: ReactNode
  /** quando informado, as células podem ser editadas */
  edit?: {
    onApply: (e: Entry, o: ApplyOptions) => void
    onSwap: (employeeId: string, date: DateStr, otherId: string) => void
    /** nova lista de lançamentos (mover ou pincel) */
    onChange: (next: Entry[]) => void
    /** retirar a pessoa da escala (só em rascunho salvo) */
    onRemove?: (employeeId: string) => void
    /** turnos oferecidos no pincel (padrão: os da escala) */
    brushShifts?: ScheduleContext['shifts']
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
  const [brush, setBrush] = useState('select')
  const toast = useToast()
  const isPhone = useMediaQuery('(max-width: 639px)')
  const [phoneView, setPhoneView] = useState<'dia' | 'tabela'>('dia')
  const [phoneDay, setPhoneDay] = useState<DateStr | null>(null)
  const byDay = isPhone && phoneView === 'dia'
  const [filtersOpen, setFiltersOpen] = useState(false)

  const days = view === 'mes' ? allDays : allDays.slice(week * 7, week * 7 + 7)
  const first = days[0] as DateStr
  const last = days[days.length - 1] as DateStr

  const shiftNames = useMemo(() => new Map(p.ctx.shifts.map((s) => [s.id, s.name])), [p.ctx.shifts])
  const { deptName, roleName } = p
  const postLabel = useCallback(
    (e: Entry) => (e.departmentId && e.jobRoleId ? `${roleName?.(e.jobRoleId) ?? 'Outra função'} · ${deptName(e.departmentId)}` : undefined),
    [deptName, roleName],
  )
  const selectedPosts = useMemo(() => {
    const emp = selected ? p.ctx.employees.find((e) => e.id === selected.employeeId) : undefined
    if (!emp || !emp.roles?.length) return []
    return postsOf(emp).map((x) => ({ ...x, label: `${roleName?.(x.jobRoleId) ?? 'Função'} · ${deptName(x.departmentId)}` }))
  }, [selected, p.ctx.employees, deptName, roleName])
  const shiftLegend = useMemo(() => {
    const used = new Set(p.entries.map((e) => e.shiftId))
    return [...p.ctx.shifts].sort((a, b) => a.start - b.start || a.name.localeCompare(b.name, 'pt-BR')).map((s, i) => ({ id: s.id, name: s.name, bar: SHIFT_BAR[i % SHIFT_BAR.length] as string, used: used.has(s.id) }))
  }, [p.ctx.shifts, p.entries])
  const shiftBars = useMemo(() => new Map(shiftLegend.map((s) => [s.id, s.bar])), [shiftLegend])
  const departments = useMemo(() => [...new Set(p.employees.map((e) => e.department))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [p.employees])
  const filtered = useMemo(
    () => p.employees.filter((e) => (deptF === 'all' || e.department === deptF) && (empF === 'all' || e.id === empF)),
    [p.employees, deptF, empF],
  )
  const summary = useMemo(() => coverageSummary(p.ctx, p.entries, days), [p.ctx, p.entries, days])
  const deficitByDate = useMemo(() => new Map(summary.days.filter((d) => d.missing > 0).map((d) => [d.date, d.missing])), [summary])
  const shownPeaks = useMemo(() => p.validation.peaks.filter((c) => c.date >= first && c.date <= last), [p.validation.peaks, first, last])
  const peakByDate = useMemo(() => {
    const m = new Map<DateStr, number>()
    for (const c of shownPeaks) m.set(c.date, (m.get(c.date) ?? 0) + Math.max(0, c.required - c.assigned))
    return m
  }, [shownPeaks])
  const shownSummary = useMemo(
    () => (deptF === 'all' ? summary : { ...summary, days: summary.days.map((d) => ({ ...d, byDepartment: d.byDepartment.filter((x) => p.deptName(x.departmentId) === deptF) })) }),
    [summary, deptF, p],
  )

  const toggleDept = useCallback((d: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n }), [])
  const preview = useCallback((candidate: Entry) => computeImpact(p.ctx, p.entries, { rangeStart: p.rangeStart, rangeEnd: p.rangeEnd }, candidate), [p.ctx, p.entries, p.rangeStart, p.rangeEnd])

  const move = (from: CellRef, to: CellRef) => {
    if (!p.edit || (from.employeeId === to.employeeId && from.date === to.date)) return
    const next = swapCells(p.entries, from, to)
    if (next === p.entries) return toast.warn('Nada foi movido', 'Férias, afastamento e indisponibilidade não podem ser movidos.')
    p.edit.onChange(next)
  }
  const brushShifts = p.edit?.brushShifts ?? p.ctx.shifts
  const onCell = (employeeId: string, date: DateStr) => {
    const here = p.entries.find((e) => e.employeeId === employeeId && e.date === date)
    if (here?.kind === 'outra_loja') return toast.info(`Em outra loja${here.note ? ` (${here.note})` : ''}`, 'Este dia vem do cadastro do folguista. Para mudar, ajuste os dias fixos dele ou a escala da outra loja.')
    if (brush === 'select') return setSelected({ employeeId, date })
    const shift = brushShifts.find((s) => s.id === brush)
    if (brush !== 'folga' && !shift) return setBrush('select')
    const old = p.entries.find((e) => e.employeeId === employeeId && e.date === date)
    if (!isMovable(old)) return toast.warn('Nada foi alterado', 'Férias, afastamento e indisponibilidade só mudam pelo painel da célula.')
    const next = paintCell(p.entries, { employeeId, date }, shift ? { kind: 'trabalho', shift } : { kind: 'folga' })
    if (next !== p.entries) p.edit?.onChange(next)
  }
  const chooseBrush = useCallback((v: string) => { setBrush(v); setSelected(null) }, [])

  const month = MONTHS[Number(p.periodStart.slice(5, 7)) - 1]?.replace(/^./, (c) => c.toUpperCase())
  const periodLabel = view === 'semana' ? `${WEEKDAY_SHORT[weekdayMon0(first)]} ${dm(first)} a ${WEEKDAY_SHORT[weekdayMon0(last)]} ${dm(last)}` : `${month} de ${p.periodStart.slice(0, 4)}`
  const selectedEntry = selected ? p.entries.find((e) => e.employeeId === selected.employeeId && e.date === selected.date) : undefined

  const day = phoneDay && days.includes(phoneDay) ? phoneDay : days.includes(p.today) ? p.today : first
  const visible = new Set(filtered.map((e) => e.id))
  const minutes = p.entries.reduce((sum, e) => (e.kind === 'trabalho' && visible.has(e.employeeId) && e.date >= first && e.date <= last && e.start !== undefined && e.end !== undefined ? sum + e.end - e.start - (e.breakMinutes ?? 0) : sum), 0)
  const open = shownSummary.days.reduce((sum, d) => sum + d.byDepartment.reduce((s, x) => s + x.missing, 0), 0) + [...peakByDate.values()].reduce((s, n) => s + n, 0)
  const stats = [
    { label: 'Pessoas na grade', value: String(filtered.length) },
    { label: 'Horas no período', value: formatDuration(minutes) },
    { label: 'Vagas em aberto', value: String(open), tone: open > 0 ? 'text-warn-fg' : 'text-success-fg' },
    { label: 'Conflitos de regra', value: String(p.validation.conflicts.length), tone: p.validation.conflicts.length > 0 ? 'text-danger-fg' : 'text-success-fg' },
  ]

  return (
    <div className="space-y-4">
      <div className="no-print rounded-card border border-line bg-white shadow-card">
      <dl className="grid grid-cols-2 border-b border-line sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="px-4 py-2 sm:py-3">
            <dt className="text-caption text-muted-strong">{s.label}</dt>
            <dd className={`num text-heading font-bold sm:text-title ${s.tone ?? ''}`}>{s.value}</dd>
          </div>
        ))}
      </dl>
      {/* barra de ferramentas */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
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
        {isPhone && <Segmented label="Leitura da escala" value={phoneView} onChange={setPhoneView} options={[{ value: 'dia', label: 'Por dia' }, { value: 'tabela', label: 'Tabela' }]} />}
        {!byDay && <><Segmented label="Visualização" value={view} onChange={setView} options={[{ value: 'semana', label: 'Semanal' }, { value: 'mes', label: 'Mensal' }]} />
        <Segmented label="Densidade" value={density} onChange={setDensity} options={[{ value: 'compact', label: 'Compacto' }, { value: 'detailed', label: 'Detalhado' }]} /></>}
        <Button size="sm" className="sm:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
          Filtros{deptF !== 'all' || empF !== 'all' ? ' (ativos)' : ''}
        </Button>
        {p.actions && <div className="ml-auto flex flex-wrap items-center gap-2">{p.actions}</div>}
      </div>
      <div className={`flex-wrap items-center justify-between gap-3 border-t border-line p-3 ${p.edit || filtersOpen ? 'flex' : 'hidden sm:flex'}`}>
        {p.edit && <BrushBar value={brush} shifts={brushShifts} onChange={chooseBrush} />}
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
      </div>
      </div>

      {byDay ? (
        <DayList employees={filtered} entries={p.entries} days={days} day={day} onDay={setPhoneDay} conflicts={p.validation.conflicts} holidays={p.holidays} today={p.today} deficitByDate={deficitByDate} peakByDate={peakByDate} shiftNames={shiftNames} shiftBars={shiftBars} dirtyKeys={p.dirtyKeys} onCell={p.edit ? onCell : undefined} postLabel={postLabel} />
      ) : (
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
        peakByDate={peakByDate}
        collapsed={collapsed}
        onToggleDept={toggleDept}
        shiftNames={shiftNames}
        postLabel={postLabel}
        shiftBars={shiftBars}
        onCell={p.edit ? onCell : undefined}
        onMove={p.edit ? move : undefined}
        selected={selected}
        dirtyKeys={p.dirtyKeys}
        onDayClick={(d) => setDayDetail(d)}
      />
      )}
      <div className="space-y-1">
        <Legend shifts={shiftLegend.filter((s) => s.used)} />
        {(p.rangeStart !== p.periodStart || p.rangeEnd !== p.periodEnd) && (
          <p className="text-caption text-muted-strong">Dias esmaecidos estão fora do período escolhido: a escala é gerada em semanas completas para validar a transição entre semanas e meses.</p>
        )}
        {p.edit && byDay && <p className="text-caption text-muted-strong">Toque em uma pessoa para editar o dia dela.</p>}
        {p.edit && !byDay && <p className="text-caption text-muted-strong">Clique em uma célula para editar, arraste para mover ou use o pincel. Um ponto escuro indica alteração ainda não salva.</p>}
      </div>

      <CoveragePanel summary={shownSummary} peaks={shownPeaks.filter((c) => deptF === 'all' || p.deptName(c.departmentId) === deptF)} deptName={p.deptName} shiftName={(id) => shiftNames.get(id) ?? id} selectedDay={dayDetail} onSelectDay={setDayDetail} />

      {p.edit && selected && selectedEntry && (
        <CellDrawer
          key={`${selected.employeeId}${selected.date}`}
          open
          employeeName={p.employees.find((e) => e.id === selected.employeeId)?.name ?? ''}
          date={selected.date}
          entry={selectedEntry}
          shifts={p.ctx.shifts}
          posts={selectedPosts}
          others={p.employees.filter((e) => e.id !== selected.employeeId && ['trabalho', 'folga'].includes(p.entries.find((x) => x.employeeId === e.id && x.date === selected.date)?.kind ?? ''))}
          preview={preview}
          onApply={(e, o) => { p.edit?.onApply(e, o); setSelected(null) }}
          onSwap={(other) => { p.edit?.onSwap(selected.employeeId, selected.date, other); setSelected(null) }}
          moveDays={
            isMovable(selectedEntry)
              ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(selected.date), i))
                  .filter((d) => d !== selected.date && isMovable(p.entries.find((e) => e.employeeId === selected.employeeId && e.date === d)))
                  .map((d) => ({ date: d, label: `${WEEKDAY_LABELS[weekdayMon0(d)]}, ${dm(d)}` }))
              : []
          }
          onMove={(d) => { move(selected, { employeeId: selected.employeeId, date: d }); setSelected(null) }}
          onRemove={p.edit.onRemove ? () => { p.edit?.onRemove?.(selected.employeeId); setSelected(null) } : undefined}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
