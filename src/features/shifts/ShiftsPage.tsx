import { zodResolver } from '@hookform/resolvers/zod'
import { Clock, MoreHorizontal, Pencil, Plus, Power, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { z } from 'zod'
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  Field,
  Input,
  Menu,
  Modal,
  PageHeader,
  Select,
  TableSkeleton,
  tableCls,
  useToast,
} from '@/components/ui'
import { formatDuration, netShiftMinutes } from '@/domain/calculations/time'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { PageHelp } from '@/features/help/PageHelp'
import { deleteShift, listShifts, saveShift } from '@/services/db'
import type { ShiftRow } from '@/services/db'

const schema = z.object({
  store_id: z.string().min(1, 'Selecione a loja.'),
  name: z.string().trim().min(1, 'Informe o nome do turno.'),
  start_time: z.string().min(1, 'Informe a entrada.'),
  end_time: z.string().min(1, 'Informe a saída.'),
  break_minutes: z.coerce.number({ message: 'Informe o intervalo.' }).int('Use minutos inteiros.').min(0, 'O intervalo não pode ser negativo.'),
})
type Values = z.input<typeof schema>

function liveNet(v: Values): { text: string; error?: string } {
  try {
    const net = netShiftMinutes(String(v.start_time), String(v.end_time), Number(v.break_minutes))
    return { text: formatDuration(net) }
  } catch (e) {
    return { text: '—', error: v.start_time && v.end_time ? (e as Error).message : undefined }
  }
}

function ShiftForm({ shift, defaultStore, stores, onDone, onCancel }: { shift: ShiftRow | null; defaultStore: string; stores: { id: string; name: string }[]; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    values: {
      store_id: shift?.store_id ?? defaultStore,
      name: shift?.name ?? '',
      start_time: shift?.start_time.slice(0, 5) ?? '',
      end_time: shift?.end_time.slice(0, 5) ?? '',
      break_minutes: shift?.break_minutes ?? 60,
    },
  })
  const errors = form.formState.errors
  const net = liveNet(form.watch())

  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={form.handleSubmit(async (raw) => {
        const v = schema.parse(raw)
        setError(null)
        try {
          netShiftMinutes(v.start_time, v.end_time, v.break_minutes)
          await saveShift(shift?.id ?? null, { ...v, name: v.name.trim(), active: shift?.active ?? true })
          onDone()
        } catch (e) {
          setError(friendlyError(e))
        }
      })}
    >
      <Alert tone="info">O turno começa e termina no mesmo dia (não atravessa a meia-noite).</Alert>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Loja" required error={errors.store_id?.message}>
          {(id) => (
            <Select id={id} disabled={!!shift} {...form.register('store_id')}>
              <option value="">Selecione…</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Nome do turno" required hint="Ex.: Abertura, Intermediário, Fechamento." error={errors.name?.message}>{(id) => <Input id={id} {...form.register('name')} />}</Field>
        <Field label="Entrada" required error={errors.start_time?.message}>{(id) => <Input id={id} type="time" {...form.register('start_time')} />}</Field>
        <Field label="Saída" required error={errors.end_time?.message}>{(id) => <Input id={id} type="time" {...form.register('end_time')} />}</Field>
        <Field label="Intervalo (minutos)" required hint="Almoço/descanso. Ex.: 60." error={errors.break_minutes?.message}>{(id) => <Input id={id} type="number" {...form.register('break_minutes')} />}</Field>
        <div className="flex flex-col justify-end text-body">
          <span className="text-muted">Jornada líquida (saída − entrada − intervalo)</span>
          <strong className="text-heading" data-testid="net-preview">{net.text}</strong>
        </div>
      </div>
      {net.error && <p role="alert" className="text-body text-danger-fg">{net.error}</p>}
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>Salvar turno</Button>
      </div>
    </form>
  )
}

/** Faixa de 24h com o turno destacado: leitura imediata de "cedo/tarde". */
function DayBar({ start, end }: { start: string; end: string }) {
  const pct = (t: string) => ((Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) / 1440) * 100
  return (
    <span aria-hidden className="relative mt-1 block h-1.5 w-32 rounded-full bg-surface-2">
      <span className="absolute inset-y-0 rounded-full bg-brand" style={{ left: `${pct(start)}%`, width: `${pct(end) - pct(start)}%` }} />
    </span>
  )
}

export function ShiftsPage() {
  const [params, setParams] = useSearchParams()
  const lookups = useLookups()
  const toast = useToast()
  const q = useAsync(() => listShifts(), [])
  const [editing, setEditing] = useState<ShiftRow | 'new' | null>(null)
  const [removing, setRemoving] = useState<ShiftRow | null>(null)
  const [busy, setBusy] = useState(false)
  const storeF = params.get('loja') ?? ''
  const rows = (q.data ?? []).filter((s) => !s.deleted_at && (!storeF || s.store_id === storeF))
  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'

  async function toggleActive(s: ShiftRow) {
    try {
      await saveShift(s.id, { store_id: s.store_id, name: s.name, start_time: s.start_time, end_time: s.end_time, break_minutes: s.break_minutes, active: !s.active })
      toast.success(s.active ? 'Turno inativado' : 'Turno reativado')
      void q.reload()
    } catch (e) {
      toast.error('Não foi possível alterar o turno', friendlyError(e))
    }
  }

  async function remove() {
    if (!removing) return
    setBusy(true)
    try {
      await deleteShift(removing.id)
      toast.success('Turno excluído', 'Escalas já geradas continuam mostrando este turno.')
      setRemoving(null)
      void q.reload()
      void lookups.reload()
    } catch (e) {
      toast.error('Não foi possível excluir', friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        icon={Clock}
        title="Turnos"
        subtitle="Horários de trabalho de cada loja, reutilizados nas escalas."
        actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Novo turno</Button>}
      />
      <PageHelp topic="turnos" />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Select aria-label="Filtrar por loja" className="max-w-xs" value={storeF} onChange={(e) => setParams(e.target.value ? { loja: e.target.value } : {}, { replace: true })}>
          <option value="">Todas as lojas</option>
          {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        {!q.loading && <span className="text-body text-muted-strong">{rows.length} turno{rows.length === 1 ? '' : 's'}</span>}
      </div>
      {q.loading && <TableSkeleton rows={5} cols={6} />}
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {!q.loading && !q.error && rows.length === 0 && (
        <EmptyState title="Nenhum turno cadastrado" action={<Button variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Criar o primeiro turno</Button>}>
          Cadastre ao menos um turno por loja para gerar escalas. Ex.: Abertura 07:00–16:24.
        </EmptyState>
      )}
      {rows.length > 0 && (
        <div className={tableCls.wrap}>
          <table className={`${tableCls.table} ${tableCls.cards}`}>
            <thead>
              <tr>{['Turno', 'Horário', 'Intervalo', 'Jornada líquida', 'Situação', ''].map((h, i) => <th key={i} className={tableCls.th}>{h || <span className="sr-only">Ações</span>}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className={s.active ? '' : 'text-muted-strong'}>
                  <td className={tableCls.td}>
                    <span className="block font-semibold text-fg">{s.name}</span>
                    <span className="block text-caption text-muted">{storeName(s.store_id)}</span>
                  </td>
                  <td className={`${tableCls.td} num`}>
                    {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                    <DayBar start={s.start_time} end={s.end_time} />
                  </td>
                  <td data-label="Intervalo" className={`${tableCls.td} num`}>{s.break_minutes} min</td>
                  <td data-label="Jornada líquida" className={`${tableCls.td} num font-semibold`}>{formatDuration(s.net_minutes)}</td>
                  <td className={tableCls.td}><Badge dot tone={s.active ? 'ok' : 'neutral'}>{s.active ? 'Ativo' : 'Inativo'}</Badge></td>
                  <td data-actions className={`${tableCls.td} text-right`}>
                    <Menu
                      label={`Ações do turno ${s.name} (${storeName(s.store_id)})`}
                      trigger={<MoreHorizontal className="size-5" aria-hidden />}
                      items={[
                        { label: 'Editar', icon: <Pencil className="size-4" aria-hidden />, onSelect: () => setEditing(s) },
                        { label: s.active ? 'Inativar' : 'Reativar', icon: <Power className="size-4" aria-hidden />, onSelect: () => void toggleActive(s) },
                        { label: 'Excluir', danger: true, icon: <Trash2 className="size-4" aria-hidden />, onSelect: () => setRemoving(s) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={editing !== null} title={editing === 'new' ? 'Novo turno' : 'Editar turno'} onClose={() => setEditing(null)}>
        {editing !== null && (
          <ShiftForm
            shift={editing === 'new' ? null : editing}
            defaultStore={storeF}
            stores={lookups.stores.filter((s) => s.active)}
            onCancel={() => setEditing(null)}
            onDone={() => { setEditing(null); toast.success('Turno salvo'); void q.reload(); void lookups.reload() }}
          />
        )}
      </Modal>
      <ConfirmDialog
        open={removing !== null}
        danger
        loading={busy}
        title="Excluir turno"
        confirmLabel="Excluir turno"
        onCancel={() => setRemoving(null)}
        onConfirm={() => void remove()}
        message={
          <div className="space-y-2">
            <p>O turno <strong className="text-fg">{removing?.name}</strong> ({removing && storeName(removing.store_id)}) sairá da lista e não poderá ser usado em novas escalas.</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>A cobertura mínima ligada a ele é removida.</li>
              <li>Ele sai do turno padrão e dos turnos permitidos dos funcionários.</li>
              <li>Escalas já geradas continuam mostrando o turno (histórico preservado).</li>
            </ul>
            <p>Se quiser só pausar o uso, prefira <strong className="text-fg">Inativar</strong>.</p>
          </div>
        }
      />
    </div>
  )
}
