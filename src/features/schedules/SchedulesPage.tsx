import { CalendarDays, CheckCircle2, Download, FolderOpen, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBox, Menu, PageHeader, Select, TableSkeleton, tableCls, useToast } from '@/components/ui'
import { diffDays, dmy } from '@/domain/calculations/dates'
import { STATUS_LABEL } from '@/domain/scheduling/labels'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import type { ScheduleRow } from '@/services/db'
import { DELETABLE_STATUS, deleteSchedule, listSchedules } from '@/services/schedules'
import { STATUS_TONE } from './ScheduleParts'

export function SchedulesPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const lookups = useLookups()
  const q = useAsync(() => listSchedules(), [])
  const [status, setStatus] = useState('')
  const [removing, setRemoving] = useState<ScheduleRow | null>(null)
  const [busy, setBusy] = useState(false)
  const storeF = params.get('loja') ?? ''
  const rows = (q.data ?? []).filter((s) => (!storeF || s.store_id === storeF) && (!status || s.status === status))
  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'

  async function remove() {
    if (!removing) return
    setBusy(true)
    try {
      await deleteSchedule(removing.id)
      toast.success('Escala excluída')
      setRemoving(null)
      void q.reload()
    } catch (e) {
      toast.error('Não foi possível excluir', friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        icon={CalendarDays}
        title="Escalas"
        subtitle="Rascunhos, escalas aprovadas e histórico de versões."
        actions={<Link to={`/escalas/nova${storeF ? `?loja=${storeF}` : ''}`}><Button variant="primary"><Plus className="size-4" aria-hidden /> Nova escala</Button></Link>}
      />
      <PageHelp topic="escalas" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select aria-label="Filtrar por loja" className="max-w-xs" value={storeF} onChange={(e) => setParams(e.target.value ? { loja: e.target.value } : {}, { replace: true })}>
          <option value="">Todas as lojas</option>
          {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por situação" className="max-w-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas as situações</option>
          {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        {!q.loading && <span className="ml-auto text-body text-muted-strong">{rows.length} escala{rows.length === 1 ? '' : 's'}</span>}
      </div>
      {(q.loading || lookups.loading) && <TableSkeleton rows={6} cols={5} />}
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {!q.loading && !q.error && rows.length === 0 && (
        <EmptyState title="Nenhuma escala encontrada" action={<Link to="/escalas/nova"><Button variant="primary"><Plus className="size-4" aria-hidden /> Criar a primeira escala</Button></Link>}>
          Ajuste os filtros ou gere uma nova escala.
        </EmptyState>
      )}
      {rows.length > 0 && (
        <div className={tableCls.wrap}>
          <table className={`${tableCls.table} ${tableCls.cards}`}>
            <thead>
              <tr>{['Loja', 'Período', 'Situação', 'Pendências', 'Criada em', ''].map((h, i) => <th key={i} className={tableCls.th}>{h || <span className="sr-only">Ações</span>}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={tableCls.td}>
                    <span className="flex items-center gap-3">
                      <span aria-hidden className={`h-9 w-1 shrink-0 rounded-full ${s.status === 'aprovada' ? 'bg-success' : ['rascunho', 'em_revisao'].includes(s.status) ? 'bg-brand' : 'bg-line-strong'}`} />
                      <span>
                        <Link to={`/escalas/${s.id}`} className="block font-semibold hover:underline">{storeName(s.store_id)}</Link>
                        <span className="num text-caption text-muted-strong">versão {s.version}</span>
                      </span>
                    </span>
                  </td>
                  <td className={`${tableCls.td} num`}>
                    <span className="block font-medium">{dmy(s.period_start)} a {dmy(s.period_end)}</span>
                    <span className="text-caption text-muted-strong">{diffDays(s.period_start, s.period_end) + 1} dias</span>
                  </td>
                  <td className={tableCls.td}><Badge dot tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge></td>
                  <td className={tableCls.td}>
                    <span className="flex flex-wrap gap-1">
                      {!s.validated_at && ['rascunho', 'em_revisao'].includes(s.status) && <Badge tone="warn">Validação pendente</Badge>}
                      {s.hard_violation_count > 0 && <Badge tone="danger">{s.hard_violation_count} violação(ões)</Badge>}
                      {s.deficit_count > 0 && <Badge tone="warn">Déficit {s.deficit_count}</Badge>}
                      {s.validated_at && s.hard_violation_count === 0 && s.deficit_count === 0 && <span className="flex items-center gap-1 text-caption text-success-fg"><CheckCircle2 className="size-4" aria-hidden /> Sem pendências</span>}
                    </span>
                  </td>
                  <td data-label="Criada em" className={`${tableCls.td} num text-muted-strong`}>{new Date(s.created_at).toLocaleDateString('pt-BR')}</td>
                  <td data-actions className={`${tableCls.td} text-right`}>
                    <Menu
                      label={`Ações da escala de ${storeName(s.store_id)} (${dmy(s.period_start)}, v${s.version})`}
                      trigger={<MoreHorizontal className="size-5" aria-hidden />}
                      items={[
                        { label: 'Abrir', icon: <FolderOpen className="size-4" aria-hidden />, onSelect: () => navigate(`/escalas/${s.id}`) },
                        { label: 'Exportar', icon: <Download className="size-4" aria-hidden />, onSelect: () => navigate(`/escalas/${s.id}?exportar=1`) },
                        ...(DELETABLE_STATUS.includes(s.status)
                          ? [{ label: 'Excluir', danger: true, icon: <Trash2 className="size-4" aria-hidden />, onSelect: () => setRemoving(s) }]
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
      <ConfirmDialog
        open={removing !== null}
        danger
        loading={busy}
        title="Excluir escala"
        confirmLabel="Excluir escala"
        onCancel={() => setRemoving(null)}
        onConfirm={() => void remove()}
        message={
          removing && (
            <p>
              A escala de <strong className="text-fg">{storeName(removing.store_id)}</strong> ({dmy(removing.period_start)} a {dmy(removing.period_end)}, versão {removing.version}) sairá da lista e não poderá mais ser editada. Escalas aprovadas não são afetadas.
            </p>
          )
        }
      />
    </div>
  )
}
