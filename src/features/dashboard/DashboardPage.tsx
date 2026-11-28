import { useState } from 'react'
import { Link } from 'react-router'
import { Card, EmptyState, ErrorBox, Input, PageHeader, Select, Spinner, tableCls } from '@/components/ui'
import type { Deficit } from '@/domain/scheduling/types'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/services/db'

function Kpi({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="text-3xl font-bold">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}

export function DashboardPage() {
  const lookups = useLookups()
  const [storeF, setStoreF] = useState('')
  const [deptF, setDeptF] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  // todos os indicadores vêm do banco (RLS limita ao que o usuário pode ver)
  const q = useAsync(async () => {
    const [stores, employees, schedules] = await Promise.all([
      supabase.from('stores').select('id, name, active').then(unwrap),
      supabase.from('employees').select('id, store_id, department_id, status').then(unwrap),
      supabase.from('schedules').select('id, store_id, status, period_start, period_end, validated_at, hard_violation_count, deficit_count, validation').then(unwrap),
    ])
    return { stores, employees, schedules }
  }, [])

  if (q.loading || lookups.loading) return <Spinner />
  if (q.error || !q.data) return <ErrorBox message={q.error ?? 'Não foi possível carregar o painel.'} onRetry={() => void q.reload()} />

  const { stores, employees, schedules } = q.data
  const inStore = <T extends { store_id: string }>(x: T) => !storeF || x.store_id === storeF
  const sch = schedules.filter((s) => inStore(s) && (!from || s.period_end >= from) && (!to || s.period_start <= to))
  const emps = employees.filter((e) => inStore(e) && e.status === 'ativo' && (!deptF || e.department_id === deptF))
  const live = sch.filter((s) => ['rascunho', 'em_revisao', 'aprovada'].includes(s.status))
  const deficitsOf = (s: (typeof schedules)[number]) =>
    (((s.validation as { deficits?: Deficit[] } | null)?.deficits ?? []).filter((d) => !deptF || d.departmentId === deptF))
  const deficitDays = new Set<string>()
  for (const s of live) for (const d of deficitsOf(s)) deficitDays.add(`${s.store_id}|${d.date}`)
  const pending = sch.filter((s) => ['rascunho', 'em_revisao'].includes(s.status) && (!s.validated_at || s.hard_violation_count > 0))

  const activeStores = stores.filter((s) => s.active && (!storeF || s.id === storeF))

  return (
    <div className="space-y-4">
      <PageHeader title="Painel inicial" subtitle="Indicadores calculados a partir dos dados cadastrados." />
      <Card>
        <div className="grid gap-2 sm:grid-cols-4">
          <Select aria-label="Filtrar por loja" value={storeF} onChange={(e) => setStoreF(e.target.value)}>
            <option value="">Todas as lojas</option>
            {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select aria-label="Filtrar por setor" value={deptF} onChange={(e) => setDeptF(e.target.value)}>
            <option value="">Todos os setores</option>
            {lookups.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Input aria-label="Período: de" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input aria-label="Período: até" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Card>

      {stores.length === 0 ? (
        <EmptyState title="Ainda não há lojas cadastradas">Comece em <Link className="underline" to="/lojas">Lojas</Link>.</EmptyState>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Kpi label="Lojas ativas" value={activeStores.length} />
            <Kpi label="Funcionários ativos" value={emps.length} />
            <Kpi label="Escalas em rascunho" value={sch.filter((s) => ['rascunho', 'em_revisao'].includes(s.status)).length} />
            <Kpi label="Escalas aprovadas" value={sch.filter((s) => s.status === 'aprovada').length} />
            <Kpi label="Escalas com pendências" value={pending.length} hint="Validação pendente ou violações" />
            <Kpi label="Dias com déficit operacional" value={deficitDays.size} />
          </div>
          <div>
            <h2 className="mb-2 font-semibold">Cobertura por loja</h2>
            {activeStores.length === 0 ? <p className="text-sm text-muted">Nenhuma loja ativa no filtro.</p> : (
              <div className={tableCls.wrap}>
                <table className={tableCls.table}>
                  <thead><tr>{['Loja', 'Funcionários ativos', 'Escalas vigentes', 'Dias com déficit', 'Situação'].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {activeStores.map((st) => {
                      const mine = live.filter((s) => s.store_id === st.id)
                      const days = new Set<string>()
                      for (const s of mine) for (const d of deficitsOf(s)) days.add(d.date)
                      return (
                        <tr key={st.id}>
                          <td className={tableCls.td}><Link className="underline" to={`/lojas/${st.id}`}>{st.name}</Link></td>
                          <td className={tableCls.td}>{emps.filter((e) => e.store_id === st.id).length}</td>
                          <td className={tableCls.td}>{mine.length}</td>
                          <td className={tableCls.td}>{days.size}</td>
                          <td className={tableCls.td}>{mine.length === 0 ? 'Sem escala' : days.size === 0 ? <span className="text-ok">Cobertura atendida</span> : <span className="text-warn">Com déficit</span>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
