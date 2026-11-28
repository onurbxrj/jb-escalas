import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Badge, Button, EmptyState, ErrorBox, PageHeader, Select, TableSkeleton, tableCls } from '@/components/ui'
import { dmy } from '@/domain/scheduling/documents'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { STATUS_LABEL, listSchedules } from '@/services/schedules'

const TONE = { rascunho: 'warn', em_revisao: 'info', aprovada: 'ok', substituida: 'neutral', cancelada: 'neutral' } as const

export function SchedulesPage() {
  const [params, setParams] = useSearchParams()
  const lookups = useLookups()
  const q = useAsync(() => listSchedules(), [])
  const [status, setStatus] = useState('')
  const storeF = params.get('loja') ?? ''
  const rows = (q.data ?? []).filter((s) => (!storeF || s.store_id === storeF) && (!status || s.status === status))
  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'

  return (
    <div>
      <PageHeader
        title="Escalas"
        subtitle="Rascunhos, escalas aprovadas e histórico de versões."
        actions={<Link to={`/escalas/nova${storeF ? `?loja=${storeF}` : ''}`}><Button variant="primary"><Plus className="size-4" aria-hidden /> Nova escala</Button></Link>}
      />
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <Select aria-label="Filtrar por loja" value={storeF} onChange={(e) => setParams(e.target.value ? { loja: e.target.value } : {}, { replace: true })}>
          <option value="">Todas as lojas</option>
          {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por situação" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas as situações</option>
          {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </div>
      {(q.loading || lookups.loading) && <TableSkeleton rows={6} cols={5} />}
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {!q.loading && !q.error && rows.length === 0 && <EmptyState title="Nenhuma escala encontrada">Use “Nova escala” para gerar a primeira.</EmptyState>}
      {rows.length > 0 && (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead><tr>{['Loja', 'Período', 'Versão', 'Situação', 'Pendências', 'Criada em'].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td className={tableCls.td}><Link to={`/escalas/${s.id}`} className="font-medium underline">{storeName(s.store_id)}</Link></td>
                  <td className={tableCls.td}>{dmy(s.period_start)} a {dmy(s.period_end)}</td>
                  <td className={tableCls.td}>v{s.version}</td>
                  <td className={tableCls.td}><Badge tone={TONE[s.status as keyof typeof TONE]}>{STATUS_LABEL[s.status]}</Badge></td>
                  <td className={tableCls.td}>
                    {!s.validated_at && ['rascunho', 'em_revisao'].includes(s.status) ? <Badge tone="warn">Validação pendente</Badge> : null}{' '}
                    {s.hard_violation_count > 0 && <Badge tone="danger">{s.hard_violation_count} violação(ões)</Badge>}{' '}
                    {s.deficit_count > 0 && <Badge tone="warn">Déficit {s.deficit_count}</Badge>}
                  </td>
                  <td className={tableCls.td}>{new Date(s.created_at).toLocaleDateString('pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
