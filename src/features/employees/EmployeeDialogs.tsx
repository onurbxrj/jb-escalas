import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Badge, Button, ConfirmDialog, ErrorBox, Field, Input, Select, Skeleton } from '@/components/ui'
import { WEEKDAY_LABELS, weekdayMon0 } from '@/domain/calculations/dates'
import { formatDuration } from '@/domain/calculations/time'
import { cellLabel } from '@/domain/scheduling/labels'
import type { Entry } from '@/domain/scheduling/types'
import { useAsync } from '@/hooks/useAsync'
import { friendlyError, supabase } from '@/lib/supabase'
import { todayInSaoPaulo } from '@/lib/today'
import { addUnavailability, listUnavailability, removeUnavailability, transferEmployee } from '@/services/db'
import type { EmployeeRow, UnavailabilityRow } from '@/services/db'

export const KIND_LABEL = { ferias: 'Férias', afastamento: 'Afastamento', indisponivel: 'Indisponibilidade' } as const

export function AbsencesDialog({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
  const q = useAsync(() => listUnavailability(employee.id), [employee.id])
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<UnavailabilityRow | null>(null)
  const form = useForm({
    resolver: zodResolver(
      z
        .object({
          kind: z.enum(['ferias', 'afastamento', 'indisponivel']),
          start_date: z.string().min(1, 'Informe a data inicial.'),
          end_date: z.string().min(1, 'Informe a data final.'),
          note: z.string(),
        })
        .refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { path: ['end_date'], message: 'A data final deve ser igual ou posterior à inicial.' }),
    ),
    defaultValues: { kind: 'ferias' as const, start_date: '', end_date: '', note: '' },
  })
  const errors = form.formState.errors

  return (
    <div className="space-y-4">
      <form
        noValidate
        className="grid gap-3 sm:grid-cols-4"
        onSubmit={form.handleSubmit(async (v) => {
          setError(null)
          try {
            await addUnavailability({ employee_id: employee.id, kind: v.kind, start_date: v.start_date, end_date: v.end_date, note: v.note.trim() || null })
            form.reset()
            void q.reload()
          } catch (e) {
            setError(friendlyError(e))
          }
        })}
      >
        <Field label="Tipo">
          {(id) => (
            <Select id={id} {...form.register('kind')}>
              {Object.entries(KIND_LABEL).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Início" error={errors.start_date?.message}>{(id) => <Input id={id} type="date" {...form.register('start_date')} />}</Field>
        <Field label="Fim" error={errors.end_date?.message}>{(id) => <Input id={id} type="date" {...form.register('end_date')} />}</Field>
        <div className="flex items-end">
          <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>Registrar</Button>
        </div>
        <Field label="Observação (sem dados médicos)" className="sm:col-span-4">{(id) => <Input id={id} {...form.register('note')} />}</Field>
      </form>
      {error && <ErrorBox message={error} />}
      {q.loading ? (
        <Skeleton className="h-24" />
      ) : (q.data ?? []).length === 0 ? (
        <p className="text-body text-muted">Nenhum registro.</p>
      ) : (
        <ul className="divide-y text-body">
          {(q.data ?? []).map((a: UnavailabilityRow) => (
            <li key={a.id} className="flex items-center justify-between py-2">
              <span>
                <strong>{KIND_LABEL[a.kind as keyof typeof KIND_LABEL]}</strong> de {a.start_date} a {a.end_date}
                {a.note ? ` — ${a.note}` : ''}
              </span>
              <Button className="min-h-8 py-1" onClick={() => setRemoving(a)}>Remover</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end"><Button onClick={onClose}>Fechar</Button></div>
      <ConfirmDialog
        open={removing !== null}
        danger
        title="Remover ausência"
        message="A ausência deixa de valer: o funcionário poderá ser escalado nesse período em novas escalas. Escalas já aprovadas não mudam."
        confirmLabel="Remover"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          try {
            await removeUnavailability(removing.id)
          } catch (e) {
            setError(friendlyError(e))
          }
          setRemoving(null)
          void q.reload()
        }}
      />
    </div>
  )
}

export function ScheduleDialog({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
  const today = todayInSaoPaulo()
  const q = useAsync(async () => {
    const { data, error } = await supabase
      .from('schedule_entries')
      .select('date, kind, start_minutes, end_minutes, schedules!inner(status, version)')
      .eq('employee_id', employee.id)
      .gte('date', today)
      .in('schedules.status', ['rascunho', 'em_revisao', 'aprovada'])
      .order('date')
      .limit(31)
    if (error) throw error
    return data
  }, [employee.id])
  return (
    <div className="space-y-3">
      <p className="text-body text-muted">
        Jornada contratual: <strong>{formatDuration(employee.weekly_minutes)}</strong> por semana, regime 5x2. Próximos dias nas escalas vigentes (aprovadas e rascunhos):
      </p>
      {q.loading && <Skeleton className="h-24" />}
      {q.error && <ErrorBox message={q.error} />}
      {!q.loading && !q.error && (q.data ?? []).length === 0 && <p className="text-body text-muted">Nenhuma escala com datas futuras para este funcionário.</p>}
      {(q.data ?? []).length > 0 && (
        <ul className="max-h-80 divide-y overflow-auto text-body">
          {(q.data ?? []).map((r) => (
            <li key={r.date + r.schedules.version} className="flex items-center justify-between py-1">
              <span>
                {r.date.split('-').reverse().join('/')} · {WEEKDAY_LABELS[weekdayMon0(r.date)]}
              </span>
              <span className="flex items-center gap-2">
                {cellLabel({ employeeId: employee.id, date: r.date, kind: r.kind as Entry['kind'], start: r.start_minutes ?? undefined, end: r.end_minutes ?? undefined })}
                <Badge tone={r.schedules.status === 'aprovada' ? 'ok' : 'warn'}>{r.schedules.status === 'aprovada' ? 'Aprovada' : 'Rascunho'}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-end"><Button onClick={onClose}>Fechar</Button></div>
    </div>
  )
}

export function TransferDialog({ employee, stores, onDone, onCancel }: { employee: EmployeeRow; stores: { id: string; name: string }[]; onDone: () => void; onCancel: () => void }) {
  const [to, setTo] = useState('')
  const [on, setOn] = useState(todayInSaoPaulo())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-3">
      <p className="text-body text-muted">Escalas já aprovadas não são alteradas. Turno padrão e turnos permitidos serão limpos (turnos pertencem à loja).</p>
      <Field label="Nova loja">
        {(id) => (
          <Select id={id} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Selecione…</option>
            {stores.filter((s) => s.id !== employee.store_id).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Data da transferência">{(id) => <Input id={id} type="date" value={on} onChange={(e) => setOn(e.target.value)} />}</Field>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button
          variant="primary"
          disabled={!to}
          loading={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await transferEmployee(employee.id, to, on, null)
              onDone()
            } catch (e) {
              setError(friendlyError(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          Transferir
        </Button>
      </div>
    </div>
  )
}
