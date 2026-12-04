import { AlertTriangle, ChevronDown, ChevronRight, Flag } from 'lucide-react'
import { memo, useMemo, useRef, useState } from 'react'
import { WEEKDAY_LABELS, WEEKDAY_SHORT, weekdayMon0, dm } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { formatDuration, formatHHMM } from '@/domain/calculations/time'
import { isMovable } from '@/domain/scheduling/manual'
import type { CellRef } from '@/domain/scheduling/manual'
import type { Entry, Violation } from '@/domain/scheduling/types'

export interface GridEmployee {
  id: string
  name: string
  role: string
  department: string
}

export type Density = 'compact' | 'detailed'

const KIND_STYLE: Record<Entry['kind'], string> = {
  trabalho: 'bg-white text-fg shadow-card ring-1 ring-inset ring-line',
  folga: 'text-muted-strong',
  ferias: 'bg-info-soft text-info-fg',
  afastamento: 'bg-leave-soft text-leave-fg',
  indisponivel: 'bg-warn-soft text-warn-fg',
  outra_loja: 'bg-away-soft text-away-fg',
}

const net = (e: Entry | undefined) =>
  e?.kind === 'trabalho' && e.start !== undefined && e.end !== undefined ? e.end - e.start - (e.breakMinutes ?? 0) : 0


/** Faixa de cor do turno, pela ordem de entrada. */
export const SHIFT_BAR = ['bg-shift-1', 'bg-shift-2', 'bg-shift-3', 'bg-shift-4']

/** Texto principal e secundário da célula (a cor nunca é o único sinal). */
function cellText(e: Entry | undefined, density: Density, shiftName?: string, post?: string): { main: string; sub?: string } {
  if (!e) return { main: '—' }
  switch (e.kind) {
    case 'trabalho': {
      const main = e.start !== undefined && e.end !== undefined ? `${formatHHMM(e.start)}–${formatHHMM(e.end)}` : 'Trabalho'
      // a função do dia (folguista em outra função) aparece em qualquer densidade
      const sub = [post, ...(density === 'detailed' ? [shiftName, e.breakMinutes ? `int. ${formatDuration(e.breakMinutes)}` : ''] : [])].filter(Boolean).join(' · ') || undefined
      return { main, sub }
    }
    case 'folga':
      return { main: 'Folga' }
    case 'ferias':
      return { main: 'Férias' }
    case 'afastamento':
      return { main: density === 'detailed' ? 'Afastamento' : 'Afast.' }
    case 'indisponivel':
      return { main: density === 'detailed' ? 'Indisponível' : 'Indisp.' }
    case 'outra_loja':
      return { main: 'Outra loja', sub: e.note }
  }
}

/** Nome acessível da célula: começa EXATAMENTE pelo que está na tela (WCAG 2.5.3) e completa com o contexto. */
function describe(name: string, d: DateStr, e: Entry | undefined, conflicts: Violation[], density: Density, shiftName?: string, post?: string) {
  const who = `${name}, ${WEEKDAY_SHORT[weekdayMon0(d)]} ${dm(d)}`
  if (!e) return `${who}: sem entrada`
  const t = cellText(e, density, shiftName, post)
  const shown = t.sub ? `${t.main} ${t.sub}` : t.main
  const extra =
    e.kind === 'trabalho'
      ? `. Jornada ${formatDuration(net(e))}${density === 'compact' ? `${e.breakMinutes ? `, intervalo ${formatDuration(e.breakMinutes)}` : ''}${shiftName ? `, turno ${shiftName}` : ''}` : ''}`
      : ''
  return `${who}: ${shown}${extra}${conflicts.length ? `. Conflito: ${conflicts.map((c) => c.message).join(' ')}` : ''}${e.note ? `. Obs.: ${e.note}` : ''}`
}

interface CellProps {
  employee: GridEmployee
  date: DateStr
  entry: Entry | undefined
  conflicts: Violation[]
  density: Density
  shiftName?: string
  /** função do dia, quando diferente do cadastro */
  post?: string
  /** classe da faixa de cor do turno */
  shiftBar?: string
  selected: boolean
  dirty: boolean
  onSelect?: (employeeId: string, date: DateStr) => void
  /** arrastar: quem começou e onde soltou */
  onDragFrom?: (cell: CellRef | null) => void
  onDropAt?: (cell: CellRef) => void
}

const Cell = memo(function Cell({ employee, date, entry, conflicts, density, shiftName, post, shiftBar, selected, dirty, onSelect, onDragFrom, onDropAt }: CellProps) {
  const [over, setOver] = useState(false)
  const t = cellText(entry, density, shiftName, post)
  const hasConflict = conflicts.length > 0
  const tip = describe(employee.name, date, entry, conflicts, density, shiftName, post)
  const cls = `relative flex w-full flex-col items-center justify-center overflow-hidden rounded-control px-1.5 text-center leading-tight ${
    density === 'detailed' ? 'min-h-[52px] py-1.5 text-caption' : 'min-h-[34px] py-1 text-caption'
  } ${hasConflict ? 'bg-danger-soft text-danger-fg ring-2 ring-inset ring-danger' : entry ? KIND_STYLE[entry.kind] : 'text-muted'} ${selected || over ? 'outline outline-2 outline-offset-1 outline-info' : ''}`
  const cell = { employeeId: employee.id, date }
  const drag = onDragFrom && onDropAt
    ? {
        draggable: isMovable(entry),
        onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', `${employee.id}|${date}`); onDragFrom(cell) },
        onDragEnd: () => onDragFrom(null),
        onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(true) },
        onDragLeave: () => setOver(false),
        onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); onDropAt(cell) },
      }
    : {}
  const inner = (
    <>
      {entry?.kind === 'trabalho' && !hasConflict && <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${shiftBar ?? 'bg-line-strong'}`} />}
      <span className={`flex items-center gap-1 whitespace-nowrap ${entry?.kind === 'folga' ? 'font-normal' : 'font-semibold'}`}>
        {hasConflict && <AlertTriangle className="size-3 shrink-0" aria-hidden />}
        <span className="num">{t.main}</span>
      </span>{' '}
      {t.sub && <span className="max-w-full truncate text-[11px] opacity-80">{t.sub}</span>}
      {dirty && <span aria-hidden title="Alterado, ainda não salvo" className="absolute right-1 top-1 size-1.5 rounded-full bg-ink" />}
    </>
  )
  return onSelect ? (
    <button type="button" {...drag} className={`${cls} hover:brightness-95`} onClick={() => onSelect(employee.id, date)} aria-label={tip} title={tip}>
      {inner}
    </button>
  ) : (
    <div className={cls} title={tip} aria-label={tip} role="img">
      {inner}
    </div>
  )
})

export interface GridProps {
  employees: GridEmployee[]
  entries: Entry[]
  days: DateStr[]
  periodStart: DateStr
  periodEnd: DateStr
  conflicts: Violation[]
  holidays: Map<DateStr, string>
  today: DateStr
  density: Density
  /** déficit total por data (alerta operacional no cabeçalho do dia) */
  deficitByDate: Map<DateStr, number>
  /** dias com horário de pico e quantas pessoas faltam neles */
  peakByDate: Map<DateStr, number>
  collapsed: Set<string>
  onToggleDept: (dept: string) => void
  shiftNames: Map<string, string>
  /** função do dia (folguista em outra função); ausente = a do cadastro */
  postLabel?: (e: Entry) => string | undefined
  /** classe da faixa de cor por turno */
  shiftBars: Map<string, string>
  onCell?: (employeeId: string, date: DateStr) => void
  /** arrastar uma célula sobre outra */
  onMove?: (from: CellRef, to: CellRef) => void
  selected?: { employeeId: string; date: DateStr } | null
  dirtyKeys?: Set<string>
  /** abre os detalhes de cobertura do dia */
  onDayClick?: (date: DateStr) => void
}

export function ScheduleGrid(p: GridProps) {
  const dragging = useRef<CellRef | null>(null)
  const { onMove } = p
  const onDragFrom = useMemo(() => (onMove ? (c: CellRef | null) => { dragging.current = c } : undefined), [onMove])
  const onDropAt = useMemo(() => (onMove ? (c: CellRef) => { const from = dragging.current; dragging.current = null; if (from) onMove(from, c) } : undefined), [onMove])
  const entryMap = useMemo(() => new Map(p.entries.map((e) => [`${e.employeeId}|${e.date}`, e])), [p.entries])
  const conflictMap = useMemo(() => {
    const m = new Map<string, Violation[]>()
    for (const c of p.conflicts) {
      if (!c.employeeId || !c.date) continue
      const k = `${c.employeeId}|${c.date}`
      m.set(k, [...(m.get(k) ?? []), c])
    }
    return m
  }, [p.conflicts])
  const weeklyConflict = useMemo(() => {
    const s = new Set<string>()
    for (const c of p.conflicts) if (c.employeeId && ['DIAS_SEMANA', 'HORAS_SEMANA', 'FOLGAS_NAO_CONSECUTIVAS', 'SEM_REGRA'].includes(c.code)) s.add(c.employeeId)
    return s
  }, [p.conflicts])

  const depts = useMemo(() => {
    const m = new Map<string, GridEmployee[]>()
    for (const e of p.employees) m.set(e.department, [...(m.get(e.department) ?? []), e])
    for (const list of m.values()) list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
  }, [p.employees])

  const colMin = p.density === 'detailed' ? 'min-w-[116px]' : 'min-w-[98px]'
  const totalCols = p.days.length + 4

  if (p.employees.length === 0) {
    return <div className="rounded-card border border-dashed border-line-strong bg-white p-8 text-center text-body text-muted-strong">Nenhum funcionário corresponde aos filtros.</div>
  }

  return (
    <div className="relative max-h-[68vh] overflow-auto rounded-card border border-line bg-white shadow-card" tabIndex={0} aria-label="Área da escala, role para ver mais dias e funcionários">
      <table className="w-full border-separate border-spacing-0 text-body" aria-label="Escala de trabalho">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 top-0 z-30 min-w-[132px] sm:min-w-[210px] border-b border-r border-line bg-surface px-3 py-2 text-left text-caption font-semibold uppercase tracking-wide text-muted-strong">
              Funcionário
            </th>
            {p.days.map((d) => {
              const wd = weekdayMon0(d)
              const isToday = d === p.today
              const hol = p.holidays.get(d)
              const out = d < p.periodStart || d > p.periodEnd
              const miss = p.deficitByDate.get(d) ?? 0
              const peak = p.peakByDate.get(d)
              const peakText = peak === undefined ? '' : peak > 0 ? `Pico: faltam ${peak}` : 'Pico'
              const bg = isToday ? 'bg-info-soft' : hol ? 'bg-brand' : wd === 6 ? 'bg-brand-soft' : wd === 5 ? 'bg-surface-2' : 'bg-surface'
              return (
                <th key={d} scope="col" className={`sticky top-0 z-20 border-b border-line px-1 py-1.5 text-center ${colMin} ${bg} ${out ? 'text-muted' : ''}`} title={hol ? `Feriado: ${hol}` : isToday ? 'Hoje' : undefined}>
                  <button
                    type="button"
                    disabled={!p.onDayClick}
                    onClick={() => p.onDayClick?.(d)}
                    className="w-full rounded-control px-1 hover:bg-black/5 disabled:cursor-default"
                    aria-label={`${WEEKDAY_SHORT[wd]} ${dm(d)}${hol ? ' Feriado' : isToday ? ' Hoje' : ''}${miss ? ` Déficit ${miss}` : ''}${peakText ? ` ${peakText}` : ''}. ${WEEKDAY_LABELS[wd]}${hol ? `, feriado: ${hol}` : ''}${miss ? `, faltam ${miss} funcionário(s)` : ''}`}
                  >
                    <span className="block text-caption font-medium uppercase tracking-wide text-muted-strong">{WEEKDAY_SHORT[wd]}</span>{' '}
                    <span className="num block text-body font-bold">{dm(d)}</span>{' '}
                    {hol && (
                      <span className="flex items-center justify-center gap-1 text-[11px] font-medium text-ink">
                        <Flag className="size-3" aria-hidden /> Feriado
                      </span>
                    )}
                    {isToday && !hol && <span className="block text-[11px] font-semibold text-info-fg">Hoje</span>}
                    {miss > 0 && (
                      <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-warn-soft px-1.5 text-[11px] font-semibold text-warn-fg">
                        <AlertTriangle className="size-3" aria-hidden /> Déficit {miss}
                      </span>
                    )}{' '}
                    {peakText && (
                      <span className={`mt-0.5 inline-flex items-center rounded-full px-1.5 text-[11px] font-semibold ${peak ? 'bg-warn-soft text-warn-fg' : 'bg-info-soft text-info-fg'}`}>{peakText}</span>
                    )}
                  </button>
                </th>
              )
            })}
            {['Horas', 'Dias', 'Folgas'].map((t) => (
              <th key={t} scope="col" className="sticky top-0 z-20 min-w-[64px] border-b border-l border-line bg-surface px-2 py-2 text-center text-caption font-semibold uppercase tracking-wide text-muted-strong">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {depts.map(([dept, list]) => {
            const isCollapsed = p.collapsed.has(dept)
            return (
              <FragmentRows key={dept}>
                <tr>
                  <th scope="rowgroup" colSpan={1} className="sticky left-0 z-10 border-b border-r border-line bg-surface-2 px-2 py-1 text-left">
                    <button
                      type="button"
                      onClick={() => p.onToggleDept(dept)}
                      aria-expanded={!isCollapsed}
                      className="flex w-full items-center gap-1 rounded-control px-1 py-0.5 text-left text-body font-semibold hover:bg-black/5"
                    >
                      {isCollapsed ? <ChevronRight className="size-4" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
                      {dept}
                      <span className="text-caption font-normal text-muted-strong">({list.length})</span>
                    </button>
                  </th>
                  <td colSpan={totalCols - 1} className="border-b border-line bg-surface-2" />
                </tr>
                {!isCollapsed &&
                  list.map((emp) => {
                    const minutes = p.days.reduce((s, d) => s + net(entryMap.get(`${emp.id}|${d}`)), 0)
                    const worked = p.days.filter((d) => entryMap.get(`${emp.id}|${d}`)?.kind === 'trabalho').length
                    const off = p.days.filter((d) => entryMap.get(`${emp.id}|${d}`)?.kind === 'folga').length
                    return (
                      <tr key={emp.id} className="group">
                        <th scope="row" className="sticky left-0 z-10 border-b border-r border-line bg-white px-3 py-1.5 text-left group-hover:bg-surface">
                          <span className="block max-w-[116px] truncate font-medium sm:max-w-[200px]" title={emp.name}>{emp.name}</span>
                          <span className="block max-w-[116px] truncate text-caption font-normal sm:max-w-[200px] text-muted-strong" title={emp.role}>{emp.role}</span>
                        </th>
                        {p.days.map((d) => {
                          const e = entryMap.get(`${emp.id}|${d}`)
                          const wd = weekdayMon0(d)
                          const out = d < p.periodStart || d > p.periodEnd
                          const tint = d === p.today ? 'bg-info-soft/40' : wd === 6 ? 'bg-brand-soft/40' : wd === 5 ? 'bg-surface/80' : ''
                          return (
                            <td key={d} className={`border-b border-line p-[3px] ${tint} ${out ? 'opacity-60' : ''}`}>
                              <Cell
                                employee={emp}
                                date={d}
                                entry={e}
                                conflicts={conflictMap.get(`${emp.id}|${d}`) ?? []}
                                density={p.density}
                                shiftName={e?.shiftId ? p.shiftNames.get(e.shiftId) : undefined}
                                post={e && e.kind === 'trabalho' ? p.postLabel?.(e) : undefined}
                                shiftBar={e?.shiftId ? p.shiftBars.get(e.shiftId) : undefined}
                                selected={p.selected?.employeeId === emp.id && p.selected.date === d}
                                dirty={p.dirtyKeys?.has(`${emp.id}|${d}`) ?? false}
                                onSelect={p.onCell}
                                onDragFrom={onDragFrom}
                                onDropAt={onDropAt}
                              />
                            </td>
                          )
                        })}
                        <td className={`num border-b border-l border-line px-2 text-center font-semibold ${weeklyConflict.has(emp.id) ? 'text-danger-fg' : ''}`} title={weeklyConflict.has(emp.id) ? 'Há conflito de jornada nesta semana' : undefined}>
                          {weeklyConflict.has(emp.id) && <AlertTriangle className="mr-1 inline size-3" aria-label="Conflito semanal" />}
                          {formatDuration(minutes)}
                        </td>
                        <td className="num border-b border-l border-line px-2 text-center">{worked}</td>
                        <td className="num border-b border-l border-line px-2 text-center">{off}</td>
                      </tr>
                    )
                  })}
              </FragmentRows>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Agrupa linhas sem criar elemento extra no DOM. */
function FragmentRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}

export function Legend({ shifts }: { shifts: { id: string; name: string; bar: string }[] }) {
  const items: [string, string][] = [
    ['bg-info-soft', 'Férias'],
    ['bg-leave-soft', 'Afastamento'],
    ['bg-warn-soft', 'Indisponível / déficit de cobertura'],
    ['bg-away-soft', 'Em outra loja'],
  ]
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-strong" aria-label="Legenda">
      {shifts.map((s) => (
        <li key={s.id} className="flex items-center gap-1.5">
          <span aria-hidden className={`inline-block h-3 w-1 rounded-full ${s.bar}`} /> {s.name}
        </li>
      ))}
      {items.map(([c, l]) => (
        <li key={l} className="flex items-center gap-1.5">
          <span aria-hidden className={`inline-block size-3 rounded border border-line-strong ${c}`} /> {l}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="inline-block size-3 rounded border-2 border-danger bg-danger-soft" /> Conflito
        <AlertTriangle className="size-3 text-danger-fg" aria-hidden />
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="inline-block size-3 rounded border border-line-strong bg-brand-soft" /> Domingo
      </li>
    </ul>
  )
}
