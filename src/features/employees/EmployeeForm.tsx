import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button, Checkbox, ErrorBox, Field, Input, ModalActions, Select, Skeleton, Textarea } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { useAsync } from '@/hooks/useAsync'
import type { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { useAuth } from '@/app/auth'
import { getFloater, listRules, saveEmployee, setFloater } from '@/services/db'
import type { EmployeeRow, FloaterConfig } from '@/services/db'
import { FloaterFields } from './FloaterFields'
import { cleanFloater } from './floaterRules'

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
      <legend className="mb-1 text-body font-medium">{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {WEEKDAY_LABELS.map((d, i) => (
          <label key={d} className="flex min-h-6 items-center gap-1.5 text-body">
            <input type="checkbox" value={String(i)} className="size-4 accent-ink" {...form.register(name)} /> {d.slice(0, 3)}
          </label>
        ))}
      </div>
      {form.formState.errors[name]?.message && (
        <p role="alert" className="mt-1 text-caption text-danger-fg">{form.formState.errors[name]?.message as string}</p>
      )}
    </fieldset>
  )
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-card border border-line p-4">
      <legend className="px-1 text-body font-semibold">{title}</legend>
      {hint && <p className="mb-3 text-caption text-muted-strong">{hint}</p>}
      {children}
    </fieldset>
  )
}

export function EmployeeForm({
  employee,
  defaultStore,
  onDone,
  onCancel,
  onOpenAbsences,
  lookups,
}: {
  lookups: ReturnType<typeof useLookups>
  employee: EmployeeRow | null
  defaultStore: string
  onDone: () => void
  onCancel: () => void
  onOpenAbsences?: () => void
}) {
  const rules = useAsync(listRules, [])
  const [error, setError] = useState<string | null>(null)
  const { isAdmin } = useAuth()
  // folguista: só o administrador vê e grava (a função no banco também recusa os demais)
  const floaterQ = useAsync(async (): Promise<FloaterConfig | null> => (isAdmin ? (employee ? getFloater(employee.id) : { storeIds: [], fixed: [], roles: [] }) : null), [isAdmin, employee?.id])
  const [floater, setFloaterDraft] = useState<FloaterConfig | null>(null)
  const floaterValue = floater ?? floaterQ.data
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched', // valida ao sair do campo e revalida a cada digitação depois do primeiro erro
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
  // erros em campos da seção recolhida abrem a seção (senão o usuário clica em Salvar e nada parece acontecer)
  const [extraOpen, setExtraOpen] = useState(!!employee && (employee.fixed_days_off.length > 0 || employee.preferred_days_off.length > 0))
  const extraError = !!(errors.fixed_days_off || errors.preferred_days_off || errors.work_rule_id || errors.admission_date || errors.phone)
  useEffect(() => {
    if (extraError) setExtraOpen(true)
  }, [extraError, form.formState.submitCount])

  if (lookups.loading) return <Skeleton className="h-64" />

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={form.handleSubmit(async (raw) => {
        const v = schema.parse(raw)
        setError(null)
        try {
          const saved = await saveEmployee(employee?.id ?? null, {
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
          const id = employee?.id ?? saved[0]?.id
          if (isAdmin && floater && id) await setFloater(id, cleanFloater(floater, v.store_id))
          onDone()
        } catch (e) {
          setError(friendlyError(e))
        }
      })}
    >
      <p className="text-caption text-muted-strong">Campos com <span className="text-danger-fg">*</span> são obrigatórios.</p>
      <Group title="Informações básicas">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nome completo" required error={errors.full_name?.message} className="sm:col-span-2">{(id) => <Input id={id} autoComplete="off" {...form.register('full_name')} />}</Field>
          <Field label="Matrícula" hint="Opcional.">{(id) => <Input id={id} {...form.register('registration')} />}</Field>
          <Field label="Loja" required error={errors.store_id?.message} hint={isNew ? undefined : 'Para mudar de loja use “Transferir”.'}>
            {(id) => (
              <Select id={id} disabled={!isNew} {...form.register('store_id')}>
                <option value="">Selecione…</option>
                {lookups.stores.filter((s) => s.active || s.id === storeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Setor" required error={errors.department_id?.message}>
            {(id) => (
              <Select id={id} {...form.register('department_id')}>
                <option value="">Selecione…</option>
                {lookups.departments.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Função" required error={errors.job_role_id?.message}>
            {(id) => (
              <Select id={id} {...form.register('job_role_id')}>
                <option value="">Selecione…</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
      </Group>

      <Group title="Jornada de trabalho">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Carga horária semanal contratual (horas)" required error={errors.weekly_hours?.message}>{(id) => <Input id={id} type="number" step="0.5" {...form.register('weekly_hours')} />}</Field>
          <Field label="Regime de escala">{(id) => <Select id={id} disabled><option>5x2 (5 dias de trabalho, 2 de folga)</option></Select>}</Field>
          <Field label="Turno padrão" required error={errors.default_shift_id?.message} hint={!storeId ? 'Escolha a loja primeiro.' : shifts.length === 0 ? 'Cadastre turnos para esta loja primeiro.' : undefined}>
            {(id) => (
              <Select id={id} disabled={!storeId} {...form.register('default_shift_id')}>
                <option value="">Selecione…</option>
                {shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)})</option>)}
              </Select>
            )}
          </Field>
          <Field label="Tipo de folga">
            {(id) => (
              <Select id={id} {...form.register('day_off_type')}>
                <option value="rotativa">Rotativa (o sistema distribui)</option>
                <option value="fixa">Fixa (dias definidos)</option>
                <option value="preferencial">Preferencial (quando possível)</option>
              </Select>
            )}
          </Field>
          <Field label="Situação">{(id) => <Select id={id} {...form.register('status')}><option value="ativo">Ativo</option><option value="inativo">Inativo</option></Select>}</Field>
        </div>
      </Group>

      {isAdmin && floaterValue && storeId && (
        <FloaterFields
          value={floaterValue}
          onChange={setFloaterDraft}
          homeStoreId={storeId}
          fixedDaysOff={(form.watch('fixed_days_off') ?? []).map(Number)}
          lookups={lookups}
        />
      )}
      {isAdmin && floaterQ.error && <ErrorBox message={floaterQ.error} />}

      <details className="rounded-card border border-line p-4" open={extraOpen} onToggle={(e) => setExtraOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer text-body font-semibold">Configurações adicionais</summary>
        <div className="mt-4 space-y-4">
          <DayChecks name="fixed_days_off" form={form} label="Folgas fixas (obrigatórias)" />
          <DayChecks name="preferred_days_off" form={form} label="Preferência de folga (atendida quando possível)" />
          <fieldset>
            <legend className="mb-1 text-body font-medium">Turnos permitidos <span className="font-normal text-muted-strong">(nenhum marcado = todos da loja)</span></legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {shifts.length === 0 && <span className="text-caption text-muted-strong">Escolha a loja para ver os turnos.</span>}
              {shifts.map((s) => <Checkbox key={s.id} value={s.id} label={s.name} {...form.register('allowed_shift_ids')} />)}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Data de admissão">{(id) => <Input id={id} type="date" {...form.register('admission_date')} />}</Field>
            <Field label="Telefone">{(id) => <Input id={id} {...form.register('phone')} />}</Field>
            <Field label="Perfil de regras de descanso">
              {(id) => (
                <Select id={id} {...form.register('work_rule_id')}>
                  <option value="">Padrão da empresa</option>
                  {(rules.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Restrições de horário" hint="Anotação livre; a escala usa “Turnos permitidos”.">{(id) => <Input id={id} {...form.register('time_restrictions')} />}</Field>
            <Field label="Observações" className="sm:col-span-2" hint="Não registre diagnósticos médicos nem dados pessoais desnecessários.">{(id) => <Textarea id={id} {...form.register('notes')} />}</Field>
          </div>
          {onOpenAbsences && (
            <p className="text-body text-muted-strong">
              Férias, afastamentos e indisponibilidades têm data inicial e final:{' '}
              <button type="button" className="font-semibold underline" onClick={onOpenAbsences}>gerenciar ausências deste funcionário</button>.
            </p>
          )}
        </div>
      </details>

      {error && <ErrorBox message={error} />}
      <ModalActions>
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>Salvar funcionário</Button>
      </ModalActions>
    </form>
  )
}
