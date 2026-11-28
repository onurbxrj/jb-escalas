import { zodResolver } from '@hookform/resolvers/zod'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { z } from 'zod'
import {
  Badge,
  Button,
  EmptyState,
  ErrorBox,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  TableSkeleton,
  tableCls,
} from '@/components/ui'
import { formatDuration, netShiftMinutes } from '@/domain/calculations/time'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { listShifts, saveShift } from '@/services/db'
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
      <p className="rounded-md bg-warn-soft p-2 text-xs text-warn-fg">
        Limitação do MVP: o turno deve começar e terminar no mesmo dia (não atravessa a meia-noite).
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Loja" error={errors.store_id?.message}>
          {(id) => (
            <Select id={id} disabled={!!shift} {...form.register('store_id')}>
              <option value="">Selecione…</option>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Nome do turno" error={errors.name?.message}>{(id) => <Input id={id} {...form.register('name')} />}</Field>
        <Field label="Entrada" error={errors.start_time?.message}>{(id) => <Input id={id} type="time" {...form.register('start_time')} />}</Field>
        <Field label="Saída" error={errors.end_time?.message}>{(id) => <Input id={id} type="time" {...form.register('end_time')} />}</Field>
        <Field label="Intervalo (minutos)" error={errors.break_minutes?.message}>{(id) => <Input id={id} type="number" {...form.register('break_minutes')} />}</Field>
        <div className="flex flex-col justify-end text-sm">
          <span className="text-muted">Jornada líquida</span>
          <strong className="text-lg" data-testid="net-preview">{net.text}</strong>
        </div>
      </div>
      {net.error && <p role="alert" className="text-sm text-danger-fg">{net.error}</p>}
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>Salvar turno</Button>
      </div>
    </form>
  )
}

export function ShiftsPage() {
  const [params, setParams] = useSearchParams()
  const lookups = useLookups()
  const q = useAsync(() => listShifts(), [])
  const [editing, setEditing] = useState<ShiftRow | 'new' | null>(null)
  const storeF = params.get('loja') ?? ''
  const rows = (q.data ?? []).filter((s) => !storeF || s.store_id === storeF)
  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'

  return (
    <div>
      <PageHeader
        title="Turnos"
        subtitle="Turnos reutilizáveis por loja. A jornada líquida é calculada em minutos inteiros."
        actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Novo turno</Button>}
      />
      <div className="mb-3 max-w-xs">
        <Select aria-label="Filtrar por loja" value={storeF} onChange={(e) => setParams(e.target.value ? { loja: e.target.value } : {}, { replace: true })}>
          <option value="">Todas as lojas</option>
          {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </div>
      {q.loading && <TableSkeleton rows={5} cols={6} />}
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {!q.loading && !q.error && rows.length === 0 && <EmptyState title="Nenhum turno cadastrado">Cadastre ao menos um turno por loja para gerar escalas.</EmptyState>}
      {rows.length > 0 && (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead>
              <tr>{['Loja', 'Turno', 'Entrada', 'Saída', 'Intervalo', 'Jornada líquida', 'Situação', 'Ações'].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={tableCls.td}>{storeName(s.store_id)}</td>
                  <td className={`${tableCls.td} font-medium`}>{s.name}</td>
                  <td className={tableCls.td}>{s.start_time.slice(0, 5)}</td>
                  <td className={tableCls.td}>{s.end_time.slice(0, 5)}</td>
                  <td className={tableCls.td}>{s.break_minutes} min</td>
                  <td className={tableCls.td}>{formatDuration(s.net_minutes)}</td>
                  <td className={tableCls.td}><Badge tone={s.active ? 'ok' : 'neutral'}>{s.active ? 'Ativo' : 'Inativo'}</Badge></td>
                  <td className={tableCls.td}>
                    <div className="flex gap-1">
                      <Button className="min-h-8 py-1" onClick={() => setEditing(s)}>Editar</Button>
                      <Button className="min-h-8 py-1" onClick={async () => { await saveShift(s.id, { store_id: s.store_id, name: s.name, start_time: s.start_time, end_time: s.end_time, break_minutes: s.break_minutes, active: !s.active }); void q.reload() }}>
                        {s.active ? 'Inativar' : 'Reativar'}
                      </Button>
                    </div>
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
            onDone={() => { setEditing(null); void q.reload() }}
          />
        )}
      </Modal>
    </div>
  )
}
