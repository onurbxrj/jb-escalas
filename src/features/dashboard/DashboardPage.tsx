import { CalendarCheck, CalendarPlus, Calculator, ChevronRight, LayoutDashboard, MoreHorizontal, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Badge, CardsSkeleton, EmptyState, ErrorBox, Menu, PageHeader, Select, TableSkeleton, tableCls } from '@/components/ui'
import { dmy } from '@/domain/calculations/dates'
import type { Deficit } from '@/domain/scheduling/types'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { supabase } from '@/lib/supabase'
import { todayInSaoPaulo } from '@/lib/today'
import { unwrap } from '@/services/db'
import { STATUS_LABEL } from '@/domain/scheduling/labels'
import { STATUS_TONE } from '@/features/schedules/ScheduleParts'
import { profileNames } from '@/services/schedules'


function Kpi({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: 'warn' | 'ok' }) {
  return (
    <div className="px-4 py-3">
      <p className="text-caption text-muted-strong">{label}</p>
      <p className={`num text-title font-bold ${tone === 'warn' && value > 0 ? 'text-warn-fg' : ''}`}>{value}</p>
      {hint && <p className="text-caption text-muted-strong">{hint}</p>}
    </div>
  )
}

function Action({ to, icon: Icon, title, hint, primary }: { to: string; icon: typeof CalendarPlus; title: string; hint: string; primary?: boolean }) {
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-card border border-line bg-white p-3 shadow-card transition-colors hover:border-ink">
      <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-control ${primary ? 'bg-brand text-ink' : 'bg-surface-2 text-fg'}`}><Icon className="size-5" /></span>
      <span className="min-w-0">
        <span className="block text-body font-semibold">{title}</span>
        <span className="block truncate text-caption text-muted-strong">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="ml-auto size-4 text-muted group-hover:text-ink" />
    </Link>
  )
}

export function DashboardPage() {
  const lookups = useLookups()
  const navigate = useNavigate()
  const [storeF, setStoreF] = useState('')
  const today = todayInSaoPaulo()

  // todos os indicadores vêm do banco (RLS limita ao que o usuário pode ver)
  const q = useAsync(async () => {
    const [employees, schedules] = await Promise.all([
      supabase.from('employees').select('id, store_id, status').then(unwrap),
      supabase
        .from('schedules')
        .select('id, store_id, status, version, period_start, period_end, created_at, created_by, approved_by, validation')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .then(unwrap),
    ])
    const people = await profileNames(schedules.flatMap((s) => [s.created_by, s.approved_by]))
    return { employees, schedules, people }
  }, [])

  const { stores, loading: lookupsLoading } = lookups
  const view = useMemo(() => {
    if (!q.data || lookupsLoading) return null
    const { employees, schedules, people } = q.data
    const inStore = <T extends { store_id: string }>(x: T) => !storeF || x.store_id === storeF
    const sch = schedules.filter(inStore)
    const live = sch.filter((s) => ['rascunho', 'em_revisao', 'aprovada'].includes(s.status))
    const deficitDays = new Set<string>()
    for (const s of live) for (const d of ((s.validation as { deficits?: Deficit[] } | null)?.deficits ?? [])) deficitDays.add(`${s.store_id}|${d.date}`)
    const current = sch.find((s) => s.status === 'aprovada' && s.period_start <= today && today <= s.period_end) ?? sch.find((s) => s.status === 'aprovada') ?? sch[0]
    return {
      activeStores: stores.filter((s) => s.active && (!storeF || s.id === storeF)).length,
      activeEmployees: employees.filter((e) => inStore(e) && e.status === 'ativo').length,
      approved: sch.filter((s) => s.status === 'aprovada').length,
      pending: sch.filter((s) => ['rascunho', 'em_revisao'].includes(s.status)).length,
      deficitDays: deficitDays.size,
      recent: sch.slice(0, 6),
      current,
      people,
      noStores: stores.length === 0,
    }
  }, [q.data, lookupsLoading, stores, storeF, today])

  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        title="Visão geral"
        subtitle="Situação das escalas e atalhos para o que você faz todo dia."
        actions={
          lookups.stores.length > 1 && (
            <Select aria-label="Filtrar por loja" className="w-auto!" value={storeF} onChange={(e) => setStoreF(e.target.value)}>
              <option value="">Todas as lojas</option>
              {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          )
        }
      />

      <PageHelp topic="comecar" title="Primeiros passos" />
      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {(q.loading || lookups.loading) && <><CardsSkeleton count={5} /><TableSkeleton rows={4} cols={5} /></>}

      {view && !q.loading && (
        <>
          {view.noStores ? (
            <EmptyState title="Ainda não há lojas cadastradas" action={<Link className="font-semibold underline" to="/lojas">Cadastrar a primeira loja</Link>}>
              Comece pelo cadastro de lojas; depois funcionários, turnos e cobertura.
            </EmptyState>
          ) : (
            <>
              <section aria-label="Indicadores" className="grid grid-cols-2 rounded-card border border-line bg-white shadow-card lg:grid-cols-5">
                <Kpi label="Funcionários ativos" value={view.activeEmployees} />
                <Kpi label="Lojas ativas" value={view.activeStores} />
                <Kpi label="Escalas aprovadas" value={view.approved} />
                <Kpi label="Escalas pendentes" value={view.pending} hint="Rascunho ou em revisão" tone="warn" />
                <Kpi label="Dias com déficit" value={view.deficitDays} hint="Cobertura abaixo do mínimo" tone="warn" />
              </section>

              <section aria-label="Ações rápidas">
                <h2 className="mb-2 text-heading font-semibold">Ações rápidas</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Action primary to="/escalas/nova" icon={CalendarPlus} title="Nova escala" hint="Gerar a próxima semana ou mês" />
                  <Action to="/funcionarios?novo=1" icon={UserPlus} title="Novo funcionário" hint="Cadastrar na loja certa" />
                  <Action to="/simulador" icon={Calculator} title="Simular equipe" hint="Equipe suficiente para a loja?" />
                  <Action to={view.current ? `/escalas/${view.current.id}` : '/escalas'} icon={CalendarCheck} title="Consultar escala atual" hint={view.current ? `${storeName(view.current.store_id)} · ${dmy(view.current.period_start)}` : 'Nenhuma escala ainda'} />
                </div>
              </section>

              <section aria-label="Escalas recentes">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-heading font-semibold">Escalas recentes</h2>
                  <Link to="/escalas" className="text-body font-medium underline">Ver todas</Link>
                </div>
                {view.recent.length === 0 ? (
                  <EmptyState title="Nenhuma escala gerada ainda" action={<Link className="font-semibold underline" to="/escalas/nova">Gerar a primeira escala</Link>} />
                ) : (
                  <div className={tableCls.wrap}>
                    <table className={`${tableCls.table} ${tableCls.cards}`}>
                      <thead>
                        <tr>{['Loja', 'Período', 'Situação', 'Responsável', ''].map((h, i) => <th key={i} className={tableCls.th}>{h || <span className="sr-only">Ações</span>}</th>)}</tr>
                      </thead>
                      <tbody>
                        {view.recent.map((s) => (
                          <tr key={s.id}>
                            <td className={tableCls.td}><Link to={`/escalas/${s.id}`} className="font-semibold hover:underline">{storeName(s.store_id)}</Link></td>
                            <td className={`${tableCls.td} num`}>{dmy(s.period_start)} a {dmy(s.period_end)} <span className="text-muted-strong">(v{s.version})</span></td>
                            <td className={tableCls.td}><Badge dot tone={STATUS_TONE[s.status] ?? 'neutral'}>{STATUS_LABEL[s.status]}</Badge></td>
                            <td data-label="Responsável" className={tableCls.td}>{(s.status === 'aprovada' && s.approved_by ? view.people.get(s.approved_by) : s.created_by ? view.people.get(s.created_by) : null) ?? '—'}</td>
                            <td data-actions className={`${tableCls.td} text-right`}>
                              <Menu label={`Ações da escala de ${storeName(s.store_id)}`} trigger={<MoreHorizontal className="size-5" aria-hidden />} items={[
                                { label: 'Abrir', onSelect: () => navigate(`/escalas/${s.id}`) },
                                { label: 'Exportar', onSelect: () => navigate(`/escalas/${s.id}?exportar=1`) },
                              ]} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  )
}
