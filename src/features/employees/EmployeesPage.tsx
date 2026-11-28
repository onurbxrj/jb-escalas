import { zodResolver } from '@hookform/resolvers/zod'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { z } from 'zod'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Textarea,
  tableCls,
} from '@/components/ui'
import { WEEKDAY_LABELS, weekdayMon0 } from '@/domain/calculations/dates'
import { cellLabel } from '@/domain/scheduling/documents'
import type { Entry } from '@/domain/scheduling/types'
import { formatDuration } from '@/domain/calculations/time'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { todayInSaoPaulo } from '@/lib/today'
import { friendlyError, supabase } from '@/lib/supabase'
import {
  addUnavailability,
  listEmployees,
  listRules,
  listUnavailability,
  removeUnavailability,
  saveEmployee,
  transferEmployee,
} from '@/services/db'
import type { EmployeeRow, UnavailabilityRow } from '@/services/db'

const schema = z
  .object({
  full_name: z.string().trim().min(3, 'Informe o nome completo.'),
  store_id: z.string().min(1, 'Selecione a loja.'),
  department_id: z.string().min(1, 'Selecione o setor.'),
  job_role_id: z.string().min(1, 'Selecione a função.'),
  weekly_hours: z.coerce.number({ message: 'Informe a jornada semanal.' }).min(1, 'A jornada deve ser maior que zero.').max(50, 'A jornada semanal máxima aceita é 50 horas.'),
  day_off_type: z.enum(['fixa', 'rotativa', 'preferencial']),
  default_shift_id: z.string().min(1, 'Selecione o turno padrão.'),
  allowed_shift_ids: z.array(z.string()),
  fixed_days_off: z.array(z.string()),
  preferred_days_off: z.array(z.string()),
  status: z.enum(['ativo', 'inativo']),
  registration: z.string(),
  admission_date: z.string(),
  phone: z.string(),
  work_rule_id: z.string(),
  time_restrictions: z.string(),
  notes: z.string(),
  })
  .superRefine((v, ctx) => {
    // o tipo de folga precisa ter dias definidos, senão a regra não teria efeito
    if (v.day_off_type === 'fixa' && v.fixed_days_off.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['fixed_days_off'], message: 'Folga fixa: marque ao menos um dia de folga fixa.' })
    }
    if (v.day_off_type === 'preferencial' && v.preferred_days_off.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['preferred_days_off'], message: 'Folga preferencial: marque ao menos um dia de preferência.' })
    }
    if (v.fixed_days_off.length > 2) {
      ctx.addIssue({ code: 'custom', path: ['fixed_days_off'], message: 'No regime 5x2 há apenas 2 folgas por semana: marque no máximo 2 dias fixos.' })
    }
  })
type FormValues = z.input<typeof schema>

function DayChecks({ name, form, label }: { name: 'fixed_days_off' | 'preferred_days_off'; form: ReturnType<typeof useForm<FormValues>>; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-3 text-sm">
        {WEEKDAY_LABELS.map((d, i) => (
          <label key={d} className="flex items-center gap-1">
            <input type="checkbox" value={String(i)} {...form.register(name)} /> {d.slice(0, 3)}
          </label>
        ))}
      </div>
      {form.formState.errors[name]?.message && (
        <p role="alert" className="mt-1 text-xs text-danger">{form.formState.errors[name]?.message as string}</p>
      )}
    </fieldset>
  )
}

function EmployeeForm({ employee, defaultStore, onDone, onCancel }: { employee: EmployeeRow | null; defaultStore: string; onDone: () => void; onCancel: () => void }) {
  const lookups = useLookups()
  const rules = useAsync(listRules, [])
  const [error, setError] = useState<string | null>(null)
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: {
      full_name: employee?.full_name ?? '',
      store_id: employee?.store_id ?? defaultStore,
      department_id: employee?.department_id ?? '',
      job_role_id: employee?.job_role_id ?? '',
      weekly_hours: employee ? employee.weekly_minutes / 60 : 44,
      day_off_type: (employee?.day_off_type as FormValues['day_off_type']) ?? 'rotativa',
      default_shift_id: employee?.default_shift_id ?? '',
      allowed_shift_ids: employee?.allowed_shift_ids ?? [],
      fixed_days_off: (employee?.fixed_days_off ?? []).map(String),
      preferred_days_off: (employee?.preferred_days_off ?? []).map(String),
      status: employee?.status === 'inativo' ? 'inativo' : 'ativo',
      registration: employee?.registration ?? '',
      admission_date: employee?.admission_date ?? '',
      phone: employee?.phone ?? '',
      work_rule_id: employee?.work_rule_id ?? '',
      time_restrictions: employee?.time_restrictions ?? '',
      notes: employee?.notes ?? '',
    },
  })
  const storeId = form.watch('store_id')
  const deptId = form.watch('department_id')
  const shifts = lookups.shifts.filter((s) => s.store_id === storeId && s.active)
  const roles = lookups.roles.filter((r) => r.active && (!r.department_id || r.department_id === deptId))
  const errors = form.formState.errors
  const isNew = !employee

  if (lookups.loading) return <Spinner />

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={form.handleSubmit(async (raw) => {
        const v = schema.parse(raw)
        setError(null)
        try {
          await saveEmployee(employee?.id ?? null, {
            store_id: v.store_id,
            full_name: v.full_name.trim(),
            department_id: v.department_id,
            job_role_id: v.job_role_id,
            weekly_minutes: Math.round(v.weekly_hours * 60),
            regime: '5x2',
            day_off_type: v.day_off_type,
            default_shift_id: v.default_shift_id,
            allowed_shift_ids: v.allowed_shift_ids,
            fixed_days_off: v.fixed_days_off.map(Number),
            preferred_days_off: v.preferred_days_off.map(Number),
            status: v.status,
            registration: v.registration.trim() || null,
            admission_date: v.admission_date || null,
            phone: v.phone.trim() || null,
            work_rule_id: v.work_rule_id || null,
            time_restrictions: v.time_restrictions.trim() || null,
            notes: v.notes.trim() || null,
          })
          onDone()
        } catch (e) {
          setError(friendlyError(e))
        }
      })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome completo" error={errors.full_name?.message} className="sm:col-span-2">
          {(id) => <Input id={id} {...form.register('full_name')} />}
        </Field>
        <Field label="Loja" error={errors.store_id?.message} hint={isNew ? undefined : 'Para mudar de loja use “Transferir”.'}>
          {(id) => (
            <Select id={id} disabled={!isNew} {...form.register('store_id')}>
              <option value="">Selecione…</option>
              {lookups.stores.filter((s) => s.active || s.id === storeId).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Setor" error={errors.department_id?.message}>
          {(id) => (
            <Select id={id} {...form.register('department_id')}>
              <option value="">Selecione…</option>
              {lookups.departments.filter((d) => d.active).map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Função" error={errors.job_role_id?.message}>
          {(id) => (
            <Select id={id} {...form.register('job_role_id')}>
              <option value="">Selecione…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Jornada semanal contratual (horas)" error={errors.weekly_hours?.message}>
          {(id) => <Input id={id} type="number" step="0.5" {...form.register('weekly_hours')} />}
        </Field>
        <Field label="Regime de escala">
          {(id) => (
            <Select id={id} disabled>
              <option>5x2 (5 dias de trabalho, 2 de folga)</option>
            </Select>
          )}
        </Field>
        <Field label="Tipo de folga">
          {(id) => (
            <Select id={id} {...form.register('day_off_type')}>
              <option value="rotativa">Rotativa</option>
              <option value="fixa">Fixa</option>
              <option value="preferencial">Preferencial</option>
            </Select>
          )}
        </Field>
        <Field label="Turno padrão" error={errors.default_shift_id?.message} hint={shifts.length === 0 ? 'Cadastre turnos para esta loja primeiro.' : undefined}>
          {(id) => (
            <Select id={id} {...form.register('default_shift_id')}>
              <option value="">Selecione…</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Situação">
          {(id) => (
            <Select id={id} {...form.register('status')}>
              <option value="ativo">Ativo</option>
              <option value="inativo">Inativo</option>
            </Select>
          )}
        </Field>
      </div>

      <DayChecks name="fixed_days_off" form={form} label="Folgas fixas (obrigatórias)" />
      <DayChecks name="preferred_days_off" form={form} label="Preferência de folga (atendida quando possível)" />

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Turnos permitidos (vazio = todos da loja)</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          {shifts.map((s) => (
            <label key={s.id} className="flex items-center gap-1">
              <input type="checkbox" value={s.id} {...form.register('allowed_shift_ids')} /> {s.name}
            </label>
          ))}
        </div>
      </fieldset>

      <details className="rounded-md border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-medium">Campos opcionais</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Matrícula">{(id) => <Input id={id} {...form.register('registration')} />}</Field>
          <Field label="Data de admissão">{(id) => <Input id={id} type="date" {...form.register('admission_date')} />}</Field>
          <Field label="Telefone">{(id) => <Input id={id} {...form.register('phone')} />}</Field>
          <Field label="Perfil de regras de descanso">
            {(id) => (
              <Select id={id} {...form.register('work_rule_id')}>
                <option value="">Padrão da empresa</option>
                {(rules.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Restrições de horário" className="sm:col-span-2">{(id) => <Input id={id} {...form.register('time_restrictions')} />}</Field>
          <Field label="Observações" className="sm:col-span-2" hint="Não registre diagnósticos médicos nem dados pessoais desnecessários.">
            {(id) => <Textarea id={id} {...form.register('notes')} />}
          </Field>
        </div>
      </details>

      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>
          Salvar funcionário
        </Button>
      </div>
    </form>
  )
}

const KIND_LABEL = { ferias: 'Férias', afastamento: 'Afastamento', indisponivel: 'Indisponibilidade' } as const

function AbsencesDialog({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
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
        <Spinner />
      ) : (q.data ?? []).length === 0 ? (
        <p className="text-sm text-muted">Nenhum registro.</p>
      ) : (
        <ul className="divide-y text-sm">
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

function ScheduleDialog({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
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
      <p className="text-sm text-muted">
        Jornada contratual: <strong>{formatDuration(employee.weekly_minutes)}</strong> por semana, regime 5x2. Próximos dias nas escalas vigentes (aprovadas e rascunhos):
      </p>
      {q.loading && <Spinner />}
      {q.error && <ErrorBox message={q.error} />}
      {!q.loading && !q.error && (q.data ?? []).length === 0 && <p className="text-sm text-muted">Nenhuma escala com datas futuras para este funcionário.</p>}
      {(q.data ?? []).length > 0 && (
        <ul className="max-h-80 divide-y overflow-auto text-sm">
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

function TransferDialog({ employee, stores, onDone, onCancel }: { employee: EmployeeRow; stores: { id: string; name: string }[]; onDone: () => void; onCancel: () => void }) {
  const [to, setTo] = useState('')
  const [on, setOn] = useState(todayInSaoPaulo())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Escalas já aprovadas não são alteradas. Turno padrão e turnos permitidos serão limpos (turnos pertencem à loja).</p>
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

export function EmployeesPage() {
  const [params, setParams] = useSearchParams()
  const lookups = useLookups()
  const q = useAsync(async () => ({ employees: await listEmployees(), absences: await listUnavailability() }), [])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ativo')
  const [editing, setEditing] = useState<EmployeeRow | 'new' | null>(null)
  const [absFor, setAbsFor] = useState<EmployeeRow | null>(null)
  const [transferFor, setTransferFor] = useState<EmployeeRow | null>(null)
  const [scheduleFor, setScheduleFor] = useState<EmployeeRow | null>(null)
  const [toggle, setToggle] = useState<EmployeeRow | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const storeF = params.get('loja') ?? ''
  const deptF = params.get('setor') ?? ''
  const roleF = params.get('funcao') ?? ''
  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }

  const today = todayInSaoPaulo()
  const currentAbsence = useMemo(() => {
    const m = new Map<string, UnavailabilityRow>()
    for (const a of q.data?.absences ?? []) if (a.start_date <= today && today <= a.end_date) m.set(a.employee_id, a)
    return m
  }, [q.data, today])

  const rows = (q.data?.employees ?? []).filter(
    (e) =>
      (!storeF || e.store_id === storeF) &&
      (!deptF || e.department_id === deptF) &&
      (!roleF || e.job_role_id === roleF) &&
      (!status || e.status === status) &&
      e.full_name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '—'

  return (
    <div>
      <PageHeader
        title="Funcionários"
        subtitle="Cadastro, jornada, ausências e transferências."
        actions={
          <Button variant="primary" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden /> Novo funcionário
          </Button>
        }
      />
      <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Input aria-label="Pesquisar por nome" placeholder="Pesquisar por nome" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Filtrar por loja" value={storeF} onChange={(e) => setParam('loja', e.target.value)}>
          <option value="">Todas as lojas</option>
          {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por setor" value={deptF} onChange={(e) => setParam('setor', e.target.value)}>
          <option value="">Todos os setores</option>
          {lookups.departments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por função" value={roleF} onChange={(e) => setParam('funcao', e.target.value)}>
          <option value="">Todas as funções</option>
          {lookups.roles.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por situação" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas as situações</option>
          <option value="ativo">Ativos</option>
          <option value="inativo">Inativos</option>
        </Select>
      </div>
      {actionError && <ErrorBox message={actionError} />}
      {q.loading && <Spinner />}
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {!q.loading && !q.error && rows.length === 0 && <EmptyState title="Nenhum funcionário encontrado">Ajuste os filtros ou cadastre um novo funcionário.</EmptyState>}
      {rows.length > 0 && (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead>
              <tr>
                {['Nome', 'Loja', 'Setor / Função', 'Jornada', 'Folga', 'Situação', 'Ações'].map((h) => (
                  <th key={h} className={tableCls.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const abs = currentAbsence.get(e.id)
                return (
                  <tr key={e.id}>
                    <td className={`${tableCls.td} font-medium`}>{e.full_name}</td>
                    <td className={tableCls.td}>{name(lookups.stores.map((s) => ({ id: s.id, name: s.name })), e.store_id)}</td>
                    <td className={tableCls.td}>{name(lookups.departments, e.department_id)} / {name(lookups.roles, e.job_role_id)}</td>
                    <td className={tableCls.td}>{formatDuration(e.weekly_minutes)}/sem · 5x2</td>
                    <td className={tableCls.td}>
                      {e.day_off_type}
                      {e.fixed_days_off.length > 0 && ` (${e.fixed_days_off.map((d) => WEEKDAY_LABELS[d]?.slice(0, 3)).join(', ')})`}
                    </td>
                    <td className={tableCls.td}>
                      {e.status === 'inativo' ? <Badge>Inativo</Badge> : abs ? <Badge tone={abs.kind === 'ferias' ? 'info' : abs.kind === 'afastamento' ? 'purple' : 'warn'}>{KIND_LABEL[abs.kind as keyof typeof KIND_LABEL]} até {abs.end_date.split('-').reverse().join('/')}</Badge> : <Badge tone="ok">Ativo</Badge>}
                    </td>
                    <td className={tableCls.td}>
                      <div className="flex flex-wrap gap-1">
                        <Button className="min-h-8 py-1" onClick={() => setEditing(e)}>Editar</Button>
                        <Button className="min-h-8 py-1" onClick={() => setScheduleFor(e)}>Escala</Button>
                        <Button className="min-h-8 py-1" onClick={() => setAbsFor(e)}>Ausências</Button>
                        <Button className="min-h-8 py-1" onClick={() => setTransferFor(e)}>Transferir</Button>
                        <Button className="min-h-8 py-1" onClick={() => setToggle(e)}>{e.status === 'inativo' ? 'Reativar' : 'Inativar'}</Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={editing !== null} title={editing === 'new' ? 'Novo funcionário' : 'Editar funcionário'} onClose={() => setEditing(null)} wide>
        {editing !== null && (
          <EmployeeForm
            employee={editing === 'new' ? null : editing}
            defaultStore={storeF}
            onCancel={() => setEditing(null)}
            onDone={() => { setEditing(null); void q.reload() }}
          />
        )}
      </Modal>
      <Modal open={absFor !== null} title={`Ausências — ${absFor?.full_name ?? ''}`} onClose={() => { setAbsFor(null); void q.reload() }} wide>
        {absFor && <AbsencesDialog employee={absFor} onClose={() => { setAbsFor(null); void q.reload() }} />}
      </Modal>
      <Modal open={scheduleFor !== null} title={`Jornada e escala — ${scheduleFor?.full_name ?? ''}`} onClose={() => setScheduleFor(null)}>
        {scheduleFor && <ScheduleDialog employee={scheduleFor} onClose={() => setScheduleFor(null)} />}
      </Modal>
      <Modal open={transferFor !== null} title={`Transferir — ${transferFor?.full_name ?? ''}`} onClose={() => setTransferFor(null)}>
        {transferFor && (
          <TransferDialog employee={transferFor} stores={lookups.stores} onCancel={() => setTransferFor(null)} onDone={() => { setTransferFor(null); void q.reload() }} />
        )}
      </Modal>
      <ConfirmDialog
        open={toggle !== null}
        title={toggle?.status === 'inativo' ? 'Reativar funcionário' : 'Inativar funcionário'}
        message={toggle?.status === 'inativo' ? 'O funcionário volta a participar das novas escalas.' : 'O funcionário deixa de participar de novas escalas. O histórico é preservado.'}
        confirmLabel={toggle?.status === 'inativo' ? 'Reativar' : 'Inativar'}
        danger={toggle?.status !== 'inativo'}
        onCancel={() => setToggle(null)}
        onConfirm={async () => {
          if (!toggle) return
          try {
            const { error } = await supabase.from('employees').update({ status: toggle.status === 'inativo' ? 'ativo' : 'inativo' }).eq('id', toggle.id)
            if (error) throw error
            setActionError(null)
          } catch (e) {
            setActionError(friendlyError(e))
          }
          setToggle(null)
          void q.reload()
        }}
      />
    </div>
  )
}
