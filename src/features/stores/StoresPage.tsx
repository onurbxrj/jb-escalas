import { zodResolver } from '@hookform/resolvers/zod'
import { FolderOpen, MoreHorizontal, Pencil, Plus, Power, Store as StoreIcon } from 'lucide-react'
import { useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '@/app/auth'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  Field,
  Input,
  Menu,
  Modal,
  ModalActions,
  PageHeader,
  Skeleton,
  TableSkeleton,
  Textarea,
  tableCls,
  useToast,
} from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { friendlyError } from '@/lib/supabase'
import { listStoreHours, listStores, saveStore, setStoreActive } from '@/services/db'
import type { Store } from '@/services/db'

const hourSchema = z.object({
  weekday: z.number(),
  is_open: z.boolean(),
  open_time: z.string(),
  close_time: z.string(),
})

const schema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome da loja.'),
    code: z.string().trim().min(1, 'Informe o código interno.').max(20, 'Use até 20 caracteres.'),
    manager_name: z.string(),
    notes: z.string(),
    hours: z.array(hourSchema),
  })
  .superRefine((v, ctx) => {
    v.hours.forEach((h, i) => {
      if (h.is_open && (!h.open_time || !h.close_time || h.close_time <= h.open_time)) {
        ctx.addIssue({
          code: 'custom',
          path: ['hours', i, 'close_time'],
          message: 'O fechamento deve ser depois da abertura.',
        })
      }
    })
  })
type FormValues = z.infer<typeof schema>

const defaultHours = () =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    is_open: true,
    open_time: '07:00',
    close_time: weekday === 6 ? '14:00' : '19:00',
  }))

function StoreForm({ store, onDone, onCancel }: { store: Store | null; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const hoursQ = useAsync(async () => (store ? listStoreHours(store.id) : null), [store?.id])
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: {
      name: store?.name ?? '',
      code: store?.code ?? '',
      manager_name: store?.manager_name ?? '',
      notes: store?.notes ?? '',
      hours: hoursQ.data
        ? defaultHours().map((d) => {
            const h = hoursQ.data?.find((x) => x.weekday === d.weekday)
            return h
              ? { weekday: d.weekday, is_open: h.is_open, open_time: h.open_time?.slice(0, 5) ?? '', close_time: h.close_time?.slice(0, 5) ?? '' }
              : d
          })
        : defaultHours(),
    },
  })
  const { fields } = useFieldArray({ control: form.control, name: 'hours' })
  const errors = form.formState.errors

  if (store && hoursQ.loading) return <Skeleton className="h-64" />

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={form.handleSubmit(async (v) => {
        setError(null)
        try {
          await saveStore(
            store?.id ?? null,
            { name: v.name.trim(), code: v.code.trim().toUpperCase(), manager_name: v.manager_name.trim() || null, notes: v.notes.trim() || null, active: store?.active ?? true },
            v.hours.map((h) => ({ weekday: h.weekday, is_open: h.is_open, open_time: h.open_time || null, close_time: h.close_time || null })),
          )
          onDone()
        } catch (e) {
          setError(friendlyError(e))
        }
      })}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Nome da loja" required error={errors.name?.message}>
          {(id) => <Input id={id} {...form.register('name')} />}
        </Field>
        <Field label="Código interno" required error={errors.code?.message}>
          {(id) => <Input id={id} {...form.register('code')} />}
        </Field>
        <Field label="Responsável" className="sm:col-span-2">
          {(id) => <Input id={id} {...form.register('manager_name')} />}
        </Field>
      </div>

      <fieldset className="rounded-control border border-line p-3">
        <legend className="px-1 text-body font-medium">Horário de funcionamento</legend>
        <div className="space-y-2">
          {fields.map((f, i) => {
            const open = form.watch(`hours.${i}.is_open`)
            return (
              <div key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-2 text-body sm:grid-cols-[6rem_auto_1fr_1fr]">
                <span>{WEEKDAY_LABELS[i]}</span>
                <label className="flex items-center gap-1">
                  <input type="checkbox" {...form.register(`hours.${i}.is_open`)} /> Abre
                </label>
                <Input type="time" aria-label={`Abertura ${WEEKDAY_LABELS[i]}`} disabled={!open} {...form.register(`hours.${i}.open_time`)} />
                <div>
                  <Input type="time" aria-label={`Fechamento ${WEEKDAY_LABELS[i]}`} disabled={!open} {...form.register(`hours.${i}.close_time`)} />
                  {errors.hours?.[i]?.close_time && (
                    <p role="alert" className="text-caption text-danger-fg">
                      {errors.hours[i]?.close_time?.message}
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </fieldset>

      <Field label="Observações">{(id) => <Textarea id={id} {...form.register('notes')} />}</Field>
      {error && <ErrorBox message={error} />}
      <ModalActions>
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>
          Salvar loja
        </Button>
      </ModalActions>
    </form>
  )
}

export function StoresPage() {
  const { isAdmin } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [editing, setEditing] = useState<Store | 'new' | null>(null)
  const [toggle, setToggle] = useState<Store | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const q = useAsync(listStores, [])

  const rows = (q.data ?? []).filter(
    (s) =>
      (showInactive || s.active) &&
      `${s.name} ${s.code}`.toLowerCase().includes(search.trim().toLowerCase()),
  )

  return (
    <div>
      <PageHeader
        icon={StoreIcon}
        title="Lojas"
        subtitle="Unidades do grupo, com horário de funcionamento por dia da semana."
        actions={
          isAdmin && (
            <Button variant="primary" onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden /> Nova loja
            </Button>
          )
        }
      />
      <PageHelp topic="lojas" />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Input
          aria-label="Pesquisar lojas"
          placeholder="Pesquisar por nome ou código"
          className="max-w-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="flex items-center gap-2 text-body">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar inativas
        </label>
      </div>
      {actionError && <ErrorBox message={actionError} />}
      {q.loading && <TableSkeleton rows={4} cols={5} />}
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {!q.loading && !q.error && rows.length === 0 && (
        <EmptyState title="Nenhuma loja encontrada" action={isAdmin && !search ? <Button variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Cadastrar loja</Button> : undefined}>
          {isAdmin ? 'Use “Nova loja” para cadastrar a primeira unidade.' : 'Peça a um administrador para liberar o seu acesso às lojas.'}
        </EmptyState>
      )}
      {rows.length > 0 && (
        <div className={tableCls.wrap}>
          <table className={`${tableCls.table} ${tableCls.cards}`}>
            <thead>
              <tr>
                <th className={tableCls.th}>Loja</th>
                <th className={tableCls.th}>Código</th>
                <th className={tableCls.th}>Responsável</th>
                <th className={tableCls.th}>Situação</th>
                <th className={tableCls.th}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={tableCls.td}>
                    <Link to={`/lojas/${s.id}`} className="font-semibold hover:underline">
                      {s.name}
                    </Link>
                  </td>
                  <td data-label="Código" className={tableCls.td}>{s.code}</td>
                  <td data-label="Responsável" className={tableCls.td}>{s.manager_name ?? '—'}</td>
                  <td className={tableCls.td}>
                    <Badge dot tone={s.active ? 'ok' : 'neutral'}>{s.active ? 'Ativa' : 'Inativa'}</Badge>
                  </td>
                  <td data-actions className={`${tableCls.td} text-right`}>
                    <Menu
                      label={`Ações da loja ${s.name}`}
                      trigger={<MoreHorizontal className="size-5" aria-hidden />}
                      items={[
                        { label: 'Abrir', icon: <FolderOpen className="size-4" aria-hidden />, onSelect: () => navigate(`/lojas/${s.id}`) },
                        ...(isAdmin
                          ? [
                              { label: 'Editar', icon: <Pencil className="size-4" aria-hidden />, onSelect: () => setEditing(s) },
                              { label: s.active ? 'Inativar' : 'Reativar', danger: s.active, icon: <Power className="size-4" aria-hidden />, onSelect: () => setToggle(s) },
                            ]
                          : []),
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={editing !== null} title={editing === 'new' ? 'Nova loja' : 'Editar loja'} onClose={() => setEditing(null)} wide>
        {editing !== null && (
          <StoreForm
            store={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onDone={() => {
              setEditing(null)
              toast.success('Loja salva')
              void q.reload()
            }}
          />
        )}
      </Modal>
      <ConfirmDialog
        open={toggle !== null}
        title={toggle?.active ? 'Inativar loja' : 'Reativar loja'}
        message={
          toggle?.active
            ? 'A loja deixa de aparecer nas escalas novas. O histórico é preservado e nada é excluído.'
            : 'A loja volta a ficar disponível.'
        }
        confirmLabel={toggle?.active ? 'Inativar' : 'Reativar'}
        danger={toggle?.active}
        onCancel={() => setToggle(null)}
        onConfirm={async () => {
          if (!toggle) return
          try {
            await setStoreActive(toggle.id, !toggle.active)
            toast.success(toggle.active ? 'Loja inativada' : 'Loja reativada')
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
