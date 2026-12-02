import { Plus, Trash2 } from 'lucide-react'
import { Alert, Badge, Button, Card, Field, Input, Select } from '@/components/ui'
import { WEEKDAY_LABELS, weekdayMon0, dm } from '@/domain/calculations/dates'
import { formatHHMM, parseHHMM } from '@/domain/calculations/time'
import type { Absence, Employee, Peak, Shift, StoreHour } from '@/domain/scheduling/types'
import { peakProblem } from '@/domain/validation/peaks'

const minutes = (v: string, fallback: number) => {
  try {
    return parseHHMM(v)
  } catch {
    return fallback
  }
}

/** Dias e horários em que a loja precisa de mais gente (recorrentes ou de uma data). */
export function PeakEditor({
  peaks,
  onChange,
  dirty,
  saving,
  onSave,
  departments,
  employees,
  absences,
  shifts,
  storeHours,
  defaultDate,
}: {
  peaks: Peak[]
  onChange: (next: Peak[]) => void
  dirty: boolean
  saving: boolean
  onSave: () => void
  departments: { id: string; name: string }[]
  employees: Employee[]
  absences: Absence[]
  shifts: Shift[]
  storeHours?: StoreHour[]
  defaultDate: string
}) {
  const set = (i: number, patch: Partial<Peak>) => onChange(peaks.map((p, k) => (k === i ? { ...p, ...patch } : p)))
  const available = (p: Peak) =>
    employees.filter((e) => {
      if (!e.active || e.departmentId !== p.departmentId) return false
      const wd = p.date !== null ? weekdayMon0(p.date) : p.weekday
      if (wd !== null && e.fixedDaysOff.includes(wd)) return false
      return p.date === null || !absences.some((a) => a.employeeId === e.id && a.startDate <= (p.date as string) && (p.date as string) <= a.endDate)
    }).length
  const invalid = peaks.some((p) => peakProblem(p, { shifts, storeHours })?.level === 'error')

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-heading font-semibold">Dias e horários de pico</h2>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onChange([...peaks, { departmentId: employees.find((e) => e.active)?.departmentId ?? '', weekday: 5, date: null, start: 600, end: 840, minCount: 2 }])}>
            <Plus className="size-4" aria-hidden /> Adicionar pico
          </Button>
          <Button size="sm" variant="primary" disabled={!dirty || invalid} loading={saving} onClick={onSave}>Salvar na loja</Button>
        </div>
      </div>
      <p className="text-caption text-muted-strong">
        Quantas pessoas do setor precisam estar de turno durante todo o horário. O intervalo conta como presença. A data específica substitui o pico semanal do setor. Sem salvar, vale só para esta escala.
      </p>
      {peaks.length === 0 && <p className="text-body text-muted-strong">Nenhum horário de pico.</p>}
      <ul className="space-y-3">
        {peaks.map((p, i) => {
          const problem = peakProblem(p, { shifts, storeHours })
          const people = available(p)
          return (
            <li key={i} aria-label={`Pico ${i + 1}`} className="space-y-2 rounded-control border border-line p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Field label="Quando">
                  {(id) => (
                    <Select id={id} value={p.date !== null ? 'date' : 'weekday'} onChange={(e) => set(i, e.target.value === 'date' ? { weekday: null, date: defaultDate } : { weekday: 5, date: null })}>
                      <option value="weekday">Toda semana</option>
                      <option value="date">Uma data</option>
                    </Select>
                  )}
                </Field>
                {p.date !== null ? (
                  <Field label="Data">{(id) => <Input id={id} type="date" value={p.date ?? ''} onChange={(e) => e.target.value && set(i, { date: e.target.value })} />}</Field>
                ) : (
                  <Field label="Dia">
                    {(id) => (
                      <Select id={id} value={String(p.weekday)} onChange={(e) => set(i, { weekday: Number(e.target.value) })}>
                        {WEEKDAY_LABELS.map((l, wd) => <option key={l} value={wd}>{l}</option>)}
                      </Select>
                    )}
                  </Field>
                )}
                <Field label="Setor do pico">
                  {(id) => (
                    <Select id={id} value={p.departmentId} onChange={(e) => set(i, { departmentId: e.target.value })}>
                      <option value="">Selecione…</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  )}
                </Field>
              </div>
              <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <Field label="Das">{(id) => <Input id={id} type="time" value={formatHHMM(p.start)} onChange={(e) => set(i, { start: minutes(e.target.value, p.start) })} />}</Field>
                <Field label="Até">{(id) => <Input id={id} type="time" value={formatHHMM(p.end)} onChange={(e) => set(i, { end: minutes(e.target.value, p.end) })} />}</Field>
                <Field label="Pessoas">{(id) => <Input id={id} type="number" min={1} value={p.minCount || ''} onChange={(e) => set(i, { minCount: Math.floor(Number(e.target.value)) })} />}</Field>
                <Button onClick={() => onChange(peaks.filter((_, k) => k !== i))}>
                  <Trash2 className="size-4" aria-hidden /> Remover
                </Button>
              </div>
              {problem ? (
                <Alert tone={problem.level === 'error' ? 'danger' : 'warn'}>{problem.message}</Alert>
              ) : (
                <p className="flex flex-wrap items-center gap-2 text-body">
                  {p.date !== null ? dm(p.date) : WEEKDAY_LABELS[p.weekday as number]} {formatHHMM(p.start)}–{formatHHMM(p.end)}: pede {p.minCount}, há {people} {people === 1 ? 'pessoa disponível' : 'pessoas disponíveis'} no setor.
                  {people < p.minCount && <Badge tone="warn">Faltam {p.minCount - people}</Badge>}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
