import { zodResolver } from '@hookform/resolvers/zod'
import { Settings } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useAuth } from '@/app/auth'
import { Badge, Button, Card, Checkbox, ConfirmDialog, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, TableSkeleton, Textarea, tableCls, useToast } from '@/components/ui'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { todayInSaoPaulo } from '@/lib/today'
import { friendlyError } from '@/lib/supabase'
import {
  addHoliday,
  createUser,
  listHolidays,
  removeHoliday,
  listAccess,
  listDepartments,
  listJobRoles,
  listProfiles,
  listRules,
  listStores,
  saveDepartment,
  saveJobRole,
  saveRule,
  setAccess,
  setProfile,
} from '@/services/db'
import type { ProfileRow, Store, WorkRuleRow } from '@/services/db'

const ruleSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do perfil.'),
  weekly_hours: z.coerce.number({ message: 'Informe um número.' }).min(1).max(60),
  daily_hours: z.coerce.number({ message: 'Informe um número.' }).min(1).max(16),
  work_days: z.coerce.number().int().min(1).max(7),
  max_consecutive_days: z.coerce.number().int().min(1).max(14),
  min_break_minutes: z.coerce.number().int().min(0),
  min_rest_hours: z.coerce.number().min(0).max(24),
  sunday_off_every_weeks: z.coerce.number().int().min(1, 'Informe 1 ou mais.'),
  require_consecutive_days_off: z.boolean(),
  valid_from: z.string().min(1, 'Informe o início da vigência.'),
  valid_to: z.string(),
  is_default: z.boolean(),
  rh_validated: z.boolean(),
  legal_reference: z.string(),
  notes: z.string(),
})
type RuleValues = z.input<typeof ruleSchema>

function RuleForm({ rule, onDone, onCancel }: { rule: WorkRuleRow | null; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<RuleValues>({
    resolver: zodResolver(ruleSchema),
    values: {
      name: rule?.name ?? '',
      weekly_hours: (rule?.weekly_max_minutes ?? 2640) / 60,
      daily_hours: (rule?.daily_max_minutes ?? 600) / 60,
      work_days: rule?.work_days ?? 5,
      max_consecutive_days: rule?.max_consecutive_days ?? 6,
      min_break_minutes: rule?.min_break_minutes ?? 60,
      min_rest_hours: (rule?.min_rest_minutes ?? 660) / 60,
      sunday_off_every_weeks: rule?.sunday_off_every_weeks ?? 3,
      require_consecutive_days_off: rule?.require_consecutive_days_off ?? false,
      valid_from: rule?.valid_from ?? todayInSaoPaulo(),
      valid_to: rule?.valid_to ?? '',
      is_default: rule?.is_default ?? false,
      rh_validated: rule?.rh_validated ?? false,
      legal_reference: rule?.legal_reference ?? '',
      notes: rule?.notes ?? '',
    },
  })
  const e = form.formState.errors
  const num = (label: string, name: keyof RuleValues, step = '1') => (
    <Field label={label} error={e[name]?.message as string | undefined}>
      {(id) => <Input id={id} type="number" step={step} {...form.register(name)} />}
    </Field>
  )
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={form.handleSubmit(async (raw) => {
        const v = ruleSchema.parse(raw)
        setError(null)
        try {
          await saveRule(rule?.id ?? null, {
            name: v.name.trim(),
            weekly_max_minutes: Math.round(v.weekly_hours * 60),
            daily_max_minutes: Math.round(v.daily_hours * 60),
            work_days: v.work_days,
            max_consecutive_days: v.max_consecutive_days,
            min_break_minutes: v.min_break_minutes,
            min_rest_minutes: Math.round(v.min_rest_hours * 60),
            sunday_off_every_weeks: v.sunday_off_every_weeks,
            require_consecutive_days_off: v.require_consecutive_days_off,
            valid_from: v.valid_from,
            valid_to: v.valid_to || null,
            is_default: v.is_default,
            rh_validated: v.rh_validated,
            legal_reference: v.legal_reference.trim() || null,
            notes: v.notes.trim() || null,
          })
          onDone()
        } catch (x) {
          setError(friendlyError(x))
        }
      })}
    >
      <p className="rounded-control bg-warn-soft p-2 text-caption text-warn-fg">
        Estes parâmetros devem ser confirmados pelo RH ou assessoria trabalhista antes do uso oficial. Marque “Validado pelo RH” somente após essa confirmação.
      </p>
      <Field label="Nome do perfil" error={e.name?.message}>{(id) => <Input id={id} {...form.register('name')} />}</Field>
      <div className="grid gap-3 sm:grid-cols-3">
        {num('Jornada semanal máxima (h)', 'weekly_hours', '0.5')}
        {num('Jornada diária máxima (h)', 'daily_hours', '0.5')}
        {num('Dias de trabalho por semana', 'work_days')}
        {num('Máx. dias consecutivos', 'max_consecutive_days')}
        {num('Intervalo mínimo (min)', 'min_break_minutes')}
        {num('Descanso entre jornadas (h)', 'min_rest_hours', '0.5')}
        {num('Domingo de folga a cada N domingos', 'sunday_off_every_weeks')}
        <Field label="Vigência: início" error={e.valid_from?.message}>{(id) => <Input id={id} type="date" {...form.register('valid_from')} />}</Field>
        <Field label="Vigência: fim (opcional)">{(id) => <Input id={id} type="date" {...form.register('valid_to')} />}</Field>
      </div>
      <div className="flex flex-wrap gap-4 text-body">
        <label className="flex items-center gap-2"><input type="checkbox" {...form.register('require_consecutive_days_off')} /> Folgas consecutivas obrigatórias</label>
        <label className="flex items-center gap-2"><input type="checkbox" {...form.register('is_default')} /> Perfil padrão da empresa</label>
        <label className="flex items-center gap-2"><input type="checkbox" {...form.register('rh_validated')} /> Validado pelo RH</label>
      </div>
      <Field label="Referência normativa / convenção coletiva">{(id) => <Input id={id} {...form.register('legal_reference')} />}</Field>
      <Field label="Observações">{(id) => <Textarea id={id} {...form.register('notes')} />}</Field>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>Salvar regra</Button>
      </div>
    </form>
  )
}

function RulesTab({ isAdmin }: { isAdmin: boolean }) {
  const q = useAsync(listRules, [])
  const [editing, setEditing] = useState<WorkRuleRow | 'new' | null>(null)
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-body text-muted">Parâmetros trabalhistas com vigência. Escalas só podem ser aprovadas com regras validadas pelo RH.</p>
        {isAdmin && <Button variant="primary" onClick={() => setEditing('new')}>Nova regra</Button>}
      </div>
      {q.loading && <TableSkeleton rows={3} cols={6} />}
      {q.error && <ErrorBox message={q.error} />}
      {(q.data ?? []).length > 0 && (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead><tr>{['Perfil', 'Jornada', 'Descanso', 'Domingos', 'Vigência', 'RH', ''].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
            <tbody>
              {(q.data ?? []).map((r) => (
                <tr key={r.id}>
                  <td className={tableCls.td}>{r.name} {r.is_default && <Badge>Padrão</Badge>}</td>
                  <td className={tableCls.td}>{r.weekly_max_minutes / 60}h/sem · {r.daily_max_minutes / 60}h/dia · {r.work_days} dias</td>
                  <td className={tableCls.td}>{r.min_rest_minutes / 60}h · máx. {r.max_consecutive_days} seguidos</td>
                  <td className={tableCls.td}>1 de folga a cada {r.sunday_off_every_weeks}</td>
                  <td className={tableCls.td}>{r.valid_from} → {r.valid_to ?? 'indeterminada'}</td>
                  <td className={tableCls.td}><Badge tone={r.rh_validated ? 'ok' : 'warn'}>{r.rh_validated ? 'Validada' : 'Não validada'}</Badge></td>
                  <td className={tableCls.td}>{isAdmin && <Button className="min-h-8 py-1" onClick={() => setEditing(r)}>Editar</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={editing !== null} title={editing === 'new' ? 'Nova regra' : 'Editar regra'} onClose={() => setEditing(null)} wide>
        {editing !== null && <RuleForm rule={editing === 'new' ? null : editing} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); void q.reload() }} />}
      </Modal>
    </div>
  )
}

function CatalogTab({ kind, isAdmin }: { kind: 'setores' | 'funcoes'; isAdmin: boolean }) {
  const depts = useAsync(listDepartments, [])
  const roles = useAsync(listJobRoles, [])
  const [name, setName] = useState('')
  const [dept, setDept] = useState('')
  const [error, setError] = useState<string | null>(null)
  const items = kind === 'setores' ? (depts.data ?? []) : (roles.data ?? [])
  const reload = () => { void depts.reload(); void roles.reload() }

  async function add() {
    setError(null)
    try {
      if (!name.trim()) throw new Error('Informe o nome.')
      if (kind === 'setores') await saveDepartment(null, { name: name.trim(), active: true })
      else await saveJobRole(null, { name: name.trim(), department_id: dept || null, active: true })
      setName('')
      reload()
    } catch (e) { setError(friendlyError(e)) }
  }
  async function toggle(id: string, active: boolean, current: { name: string; department_id?: string | null }) {
    try {
      if (kind === 'setores') await saveDepartment(id, { name: current.name, active })
      else await saveJobRole(id, { name: current.name, department_id: current.department_id ?? null, active })
      reload()
    } catch (e) { setError(friendlyError(e)) }
  }
  return (
    <div className="space-y-3">
      {isAdmin && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label={kind === 'setores' ? 'Novo setor' : 'Nova função'}>{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          {kind === 'funcoes' && (
            <Field label="Setor (opcional)">{(id) => <Select id={id} value={dept} onChange={(e) => setDept(e.target.value)}><option value="">Qualquer setor</option>{(depts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>}</Field>
          )}
          <Button variant="primary" onClick={() => void add()}>Adicionar</Button>
        </div>
      )}
      {error && <ErrorBox message={error} />}
      {(depts.loading || roles.loading) && <TableSkeleton rows={4} cols={2} />}
      <ul className="divide-y rounded-card border border-line bg-white text-body">
        {items.map((it) => (
          <li key={it.id} className="flex items-center justify-between px-3 py-2">
            <span>{it.name} {!it.active && <Badge>Inativo</Badge>}</span>
            {isAdmin && <Button className="min-h-8 py-1" onClick={() => void toggle(it.id, !it.active, it as { name: string; department_id?: string | null })}>{it.active ? 'Inativar' : 'Reativar'}</Button>}
          </li>
        ))}
      </ul>
    </div>
  )
}

const userSchema = z.object({
  full_name: z.string().trim().min(1, 'Informe o nome.'),
  email: z.email('Informe um e-mail válido.'),
  password: z.string().min(10, 'Use ao menos 10 caracteres.'),
  role: z.enum(['manager', 'admin']),
  store_ids: z.array(z.string()),
})
type UserValues = z.infer<typeof userSchema>

function UserForm({ stores, onDone, onCancel }: { stores: Store[]; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<UserValues>({ resolver: zodResolver(userSchema), defaultValues: { full_name: '', email: '', password: '', role: 'manager', store_ids: [] } })
  const { errors, isSubmitting } = form.formState
  const role = form.watch('role')
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={form.handleSubmit(async (v) => {
        setError(null)
        try {
          await createUser({ ...v, store_ids: v.role === 'manager' ? v.store_ids : [] })
          onDone()
        } catch (e) {
          setError(friendlyError(e))
        }
      })}
    >
      {error && <ErrorBox message={error} />}
      <Field label="Nome" required error={errors.full_name?.message}>{(id) => <Input id={id} {...form.register('full_name')} />}</Field>
      <Field label="E-mail" required error={errors.email?.message}>{(id) => <Input id={id} type="email" autoComplete="off" {...form.register('email')} />}</Field>
      <Field label="Senha inicial" required error={errors.password?.message} hint="Ao menos 10 caracteres. Entregue à pessoa por um meio seguro.">{(id) => <Input id={id} type="password" autoComplete="new-password" {...form.register('password')} />}</Field>
      <Field label="Perfil">
        {(id) => (
          <Select id={id} {...form.register('role')}>
            <option value="manager">Gestor de loja</option>
            <option value="admin">Administrador</option>
          </Select>
        )}
      </Field>
      {role === 'manager' && (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-body font-medium">Lojas liberadas</legend>
          {stores.map((s) => <Checkbox key={s.id} value={s.id} label={s.name} {...form.register('store_ids')} />)}
        </fieldset>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={isSubmitting}>Criar usuário</Button>
      </div>
    </form>
  )
}

type ProfileChange = { profile: ProfileRow; role: 'admin' | 'manager'; active: boolean }

function UsersTab() {
  const toast = useToast()
  const { profile: me } = useAuth()
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState<ProfileChange | null>(null)
  const [saving, setSaving] = useState(false)
  const q = useAsync(async () => ({ profiles: await listProfiles(), access: await listAccess(), stores: await listStores() }), [])
  const [error, setError] = useState<string | null>(null)
  async function apply() {
    if (!pending) return
    setSaving(true)
    setError(null)
    try {
      await setProfile(pending.profile.id, { role: pending.role, active: pending.active })
      // mudou o próprio acesso: recarrega para o menu e as permissões acompanharem
      if (pending.profile.id === me?.id) return window.location.reload()
      void q.reload()
    } catch (x) {
      setError(friendlyError(x))
    } finally {
      setSaving(false)
      setPending(null)
    }
  }
  if (q.loading) return <TableSkeleton rows={3} cols={3} />
  if (q.error || !q.data) return <ErrorBox message={q.error ?? 'Erro ao carregar usuários.'} />
  const { profiles, access, stores } = q.data
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body text-muted-strong">Crie usuários, defina o perfil e as lojas liberadas de cada gestor.</p>
        <Button variant="primary" onClick={() => setCreating(true)}>Novo usuário</Button>
      </div>
      {error && <ErrorBox message={error} />}
      {profiles.length === 0 && <EmptyState title="Nenhum usuário" />}
      {profiles.map((p) => {
        const mine = new Set(access.filter((a) => a.user_id === p.id).map((a) => a.store_id))
        return (
          <Card key={p.id}>
            <div className="flex flex-wrap items-center gap-3">
              <strong className="mr-auto">{p.full_name || p.id}</strong>
              <Select aria-label={`Perfil de ${p.full_name}`} className="w-auto" value={p.role} onChange={(e) => setPending({ profile: p, role: e.target.value as 'admin' | 'manager', active: p.active })}>
                <option value="manager">Gestor de loja</option>
                <option value="admin">Administrador</option>
              </Select>
              <label className="flex items-center gap-1 text-body"><input type="checkbox" checked={p.active} onChange={(e) => setPending({ profile: p, role: p.role as 'admin' | 'manager', active: e.target.checked })} /> Ativo</label>
            </div>
            {p.role === 'manager' && (
              <div className="mt-2 flex flex-wrap gap-3 text-body">
                {stores.map((s) => (
                  <label key={s.id} className="flex items-center gap-1">
                    <input type="checkbox" checked={mine.has(s.id)} onChange={async (e) => { const next = new Set(mine); if (e.target.checked) next.add(s.id); else next.delete(s.id); try { await setAccess(p.id, [...next]); void q.reload() } catch (x) { setError(friendlyError(x)) } }} /> {s.name}
                  </label>
                ))}
              </div>
            )}
          </Card>
        )
      })}
      <Modal open={creating} title="Novo usuário" onClose={() => setCreating(false)}>
        <UserForm stores={stores.filter((s) => s.active)} onCancel={() => setCreating(false)} onDone={() => { setCreating(false); toast.success('Usuário criado'); void q.reload() }} />
      </Modal>
      <ConfirmDialog
        open={pending !== null}
        title="Alterar acesso"
        message={pending && `${pending.profile.full_name || 'Usuário'} passará a ser ${pending.role === 'admin' ? 'Administrador' : 'Gestor de loja'}, ${pending.active ? 'ativo' : 'inativo (sem acesso)'}.`}
        confirmLabel="Alterar acesso"
        loading={saving}
        onCancel={() => setPending(null)}
        onConfirm={() => void apply()}
      />
    </div>
  )
}

function HolidaysTab({ isAdmin }: { isAdmin: boolean }) {
  const q = useAsync(async () => ({ holidays: await listHolidays(), stores: await listStores() }), [])
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  const [store, setStore] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function add() {
    setError(null)
    try {
      if (!date) throw new Error('Informe a data do feriado.')
      if (!name.trim()) throw new Error('Informe o nome do feriado.')
      await addHoliday({ holiday_date: date, name: name.trim(), store_id: store || null })
      setDate('')
      setName('')
      void q.reload()
    } catch (e) { setError(friendlyError(e)) }
  }
  const storeName = (id: string | null) => (id ? (q.data?.stores.find((x) => x.id === id)?.name ?? '—') : 'Todas as lojas')
  return (
    <div className="space-y-3">
      <p className="text-body text-muted-strong">Feriados aparecem destacados no cabeçalho das escalas e nos documentos exportados. Não alteram as regras de geração.</p>
      {isAdmin && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Data">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Nome do feriado">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Vale para">{(id) => <Select id={id} value={store} onChange={(e) => setStore(e.target.value)}><option value="">Todas as lojas</option>{(q.data?.stores ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
          <Button variant="primary" onClick={() => void add()}>Adicionar</Button>
        </div>
      )}
      {error && <ErrorBox message={error} />}
      {q.loading && <TableSkeleton rows={4} cols={3} />}
      {!q.loading && (q.data?.holidays ?? []).length === 0 && <EmptyState title="Nenhum feriado cadastrado" />}
      <ul className="divide-y rounded-card border border-line bg-white text-body">
        {(q.data?.holidays ?? []).map((h) => (
          <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span><span className="num font-medium">{h.holiday_date.split('-').reverse().join('/')}</span> — {h.name} <span className="text-muted-strong">({storeName(h.store_id)})</span></span>
            {isAdmin && <Button size="sm" onClick={async () => { await removeHoliday(h.id); void q.reload() }}>Remover</Button>}
          </li>
        ))}
      </ul>
    </div>
  )
}

const TABS = [
  ['regras', 'Regras trabalhistas'],
  ['feriados', 'Feriados'],
  ['setores', 'Setores'],
  ['funcoes', 'Funções'],
  ['usuarios', 'Usuários'],
] as const

export function SettingsPage() {
  const { isAdmin } = useAuth()
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('regras')
  return (
    <div className="space-y-4">
      <PageHeader icon={Settings} title="Configurações" subtitle={isAdmin ? 'Regras, setores, funções e usuários.' : 'Somente administradores alteram estas configurações.'} />
      <PageHelp topic="configuracoes" />
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.filter(([k]) => k !== 'usuarios' || isAdmin).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 text-body ${tab === k ? 'border-brand font-semibold' : 'border-transparent text-muted'}`}>{l}</button>
        ))}
      </div>
      {tab === 'regras' && <RulesTab isAdmin={isAdmin} />}
      {tab === 'feriados' && <HolidaysTab isAdmin={isAdmin} />}
      {tab === 'setores' && <CatalogTab kind="setores" isAdmin={isAdmin} />}
      {tab === 'funcoes' && <CatalogTab kind="funcoes" isAdmin={isAdmin} />}
      {tab === 'usuarios' && isAdmin && <UsersTab />}
    </div>
  )
}
