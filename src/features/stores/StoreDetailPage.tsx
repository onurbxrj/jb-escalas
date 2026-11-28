import { Link, useParams } from 'react-router'
import { Badge, Card, EmptyState, ErrorBox, PageHeader, Skeleton, tableCls } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { getStore, listEmployees, listStoreHours } from '@/services/db'
import { supabase } from '@/lib/supabase'

export function StoreDetailPage() {
  const { id = '' } = useParams()
  const lookups = useLookups()
  const q = useAsync(async () => {
    const [store, hours, employees, schedules] = await Promise.all([
      getStore(id),
      listStoreHours(id),
      listEmployees(id),
      supabase
        .from('schedules')
        .select('id, period_start, period_end, version, status')
        .eq('store_id', id)
        .order('period_start', { ascending: false })
        .then((r) => r.data ?? []),
    ])
    return { store, hours, employees, schedules }
  }, [id])

  if (q.loading || lookups.loading) return <div role="status" aria-label="Carregando loja" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-48" /></div>
  if (q.error || !q.data) return <ErrorBox message={q.error ?? 'Loja não encontrada ou sem permissão.'} onRetry={() => void q.reload()} />
  const { store, hours, employees, schedules } = q.data

  const deptName = (deptId: string) => lookups.departments.find((d) => d.id === deptId)?.name ?? '—'
  const byDept = new Map<string, number>()
  for (const e of employees) if (e.status === 'ativo') byDept.set(e.department_id, (byDept.get(e.department_id) ?? 0) + 1)

  return (
    <div className="space-y-4">
      <PageHeader title={store.name} subtitle={`Código ${store.code}${store.manager_name ? ` · Responsável: ${store.manager_name}` : ''}`} />
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge tone={store.active ? 'ok' : 'neutral'}>{store.active ? 'Ativa' : 'Inativa'}</Badge>
        <Link className="underline" to={`/lojas/${id}/cobertura`}>Cobertura mínima</Link>
        <Link className="underline" to={`/turnos?loja=${id}`}>Turnos</Link>
        <Link className="underline" to={`/funcionarios?loja=${id}`}>Funcionários</Link>
        <Link className="underline" to={`/escalas?loja=${id}`}>Escalas</Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Horário de funcionamento</h2>
          <table className={tableCls.table}>
            <tbody>
              {WEEKDAY_LABELS.map((label, wd) => {
                const h = hours.find((x) => x.weekday === wd)
                return (
                  <tr key={label}>
                    <td className="py-1 pr-4">{label}</td>
                    <td>{h?.is_open ? `${h.open_time?.slice(0, 5)} às ${h.close_time?.slice(0, 5)}` : 'Fechada'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Setores com funcionários ativos</h2>
          {byDept.size === 0 ? (
            <p className="text-sm text-muted">Nenhum funcionário ativo vinculado.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {[...byDept].map(([dept, n]) => (
                <li key={dept}>
                  {deptName(dept)}: <strong>{n}</strong>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">Escalas</h2>
        {schedules.length === 0 ? (
          <EmptyState title="Nenhuma escala gerada para esta loja." />
        ) : (
          <ul className="space-y-1 text-sm">
            {schedules.map((s) => (
              <li key={s.id}>
                <Link className="underline" to={`/escalas/${s.id}`}>
                  {s.period_start} a {s.period_end} (v{s.version})
                </Link>{' '}
                — {s.status}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
