import { CalendarCheck, CalendarPlus, Calculator, ChevronRight, LayoutDashboard, MoreHorizontal, Store as StoreIcon, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/app/auth'
import { Badge, Button, CardsSkeleton, EmptyState, ErrorBox, Menu, PageHeader, Select, TableSkeleton, tableCls } from '@/components/ui'
import { WEEKDAY_LABELS, addDays, dm, dmy, startOfWeek, weekdayMon0 } from '@/domain/calculations/dates'
import { STATUS_LABEL } from '@/domain/scheduling/labels'
import type { Deficit } from '@/domain/scheduling/types'
import { PageHelp } from '@/features/help/PageHelp'
import { STATUS_TONE } from '@/features/schedules/ScheduleParts'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { supabase } from '@/lib/supabase'
import { todayInSaoPaulo } from '@/lib/today'
import { unwrap } from '@/services/db'
import { profileNames } from '@/services/schedules'
import { scheduleForWeek } from './weeks'

/** atraso em cascata das entradas (a animação some com "reduzir movimento") */
const stagger = (i: number): CSSProperties => ({ animationDelay: `${i * 60}ms` })

function Kpi({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: 'warn' }) {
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
    <Link to={to} className="group flex items-center gap-3 rounded-card border border-line bg-white p-3 shadow-card transition hover:-translate-y-0.5 hover:border-ink hover:shadow-raised">
      <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-control ${primary ? 'bg-brand text-ink' : 'bg-surface-2 text-fg'}`}><Icon className="size-5" /></span>
      <span className="min-w-0">
        <span className="block text-body font-semibold">{title}</span>
        <span className="block truncate text-caption text-muted-strong">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="ml-auto size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
    </Link>
  )
}

/** Situação de uma semana da loja, com a ação que resolve. */
function WeekCell({ label, schedule, storeId, weekStart }: { label: string; schedule: { id: string; status: string } | null; storeId: string; weekStart: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-control bg-surface px-3 py-2">
      <span className="min-w-0">
        <span className="block text-caption text-muted-strong">{label} · {dm(weekStart)} a {dm(addDays(weekStart, 6))}</span>
        {schedule ? <Badge dot tone={STATUS_TONE[schedule.status] ?? 'neutral'}>{STATUS_LABEL[schedule.status]}</Badge> : <span className="text-body font-medium text-warn-fg">Sem escala</span>}
      </span>
      {schedule ? (
        <Link to={`/escalas/${schedule.id}`} className="shrink-0 text-body font-medium underline underline-offset-4">Abrir</Link>
      ) : (
        <Link to={`/escalas/nova?loja=${storeId}`} className="shrink-0"><Button size="sm" variant="primary">Gerar</Button></Link>
      )}
    </div>
  )
}

export function DashboardPage() {
  const lookups = useLookups()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [storeF, setStoreF] = useState('')
  const today = todayInSaoPaulo()
  const thisWeek = startOfWeek(today)
  const nextWeek = addDays(thisWeek, 7)

  // todos os números vêm do banco (RLS limita ao que o usuário pode ver)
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
    // quem trabalha hoje, pela escala que vale nesta semana em cada loja
    const valid = [...new Set(schedules.map((s) => s.store_id))].map((id) => scheduleForWeek(schedules, id, thisWeek)).filter((s) => s !== null)
    const working = valid.length
      ? await supabase.from('schedule_entries').select('schedule_id').in('schedule_id', valid.map((s) => s.id)).eq('date', today).eq('kind', 'trabalho').then(unwrap)
      : []
    const people = await profileNames(schedules.flatMap((s) => [s.created_by, s.approved_by]))
    return { employees, schedules, working, people }
  }, [])

  const { stores, loading: lookupsLoading } = lookups
  const view = useMemo(() => {
    if (!q.data || lookupsLoading) return null
    const { employees, schedules, working, people } = q.data
    const inStore = <T extends { store_id: string }>(x: T) => !storeF || x.store_id === storeF
    const sch = schedules.filter(inStore)
    const live = sch.filter((s) => ['rascunho', 'em_revisao', 'aprovada'].includes(s.status))
    const deficitDays = new Set<string>()
    for (const s of live) for (const d of ((s.validation as { deficits?: Deficit[] } | null)?.deficits ?? [])) deficitDays.add(`${s.store_id}|${d.date}`)
    const activeStores = stores.filter((s) => s.active && (!storeF || s.id === storeF)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    const weeks = activeStores.map((store) => {
      const current = scheduleForWeek(schedules, store.id, thisWeek)
      return {
        store,
        current,
        next: scheduleForWeek(schedules, store.id, nextWeek),
        staff: employees.filter((e) => e.store_id === store.id && e.status === 'ativo').length,
        today: current ? working.filter((w) => w.schedule_id === current.id).length : null,
      }
    })
    const current = sch.find((s) => s.status === 'aprovada' && s.period_start <= today && today <= s.period_end) ?? sch.find((s) => s.status === 'aprovada') ?? sch[0]
    return {
      activeStores: activeStores.length,
      activeEmployees: employees.filter((e) => inStore(e) && e.status === 'ativo').length,
      approved: sch.filter((s) => s.status === 'aprovada').length,
      pending: sch.filter((s) => ['rascunho', 'em_revisao'].includes(s.status)).length,
      deficitDays: deficitDays.size,
      missingWeeks: weeks.filter((w) => !w.current || !w.next).length,
      weeks,
      recent: sch.slice(0, 5),
      current,
      people,
      noStores: stores.length === 0,
    }
  }, [q.data, lookupsLoading, stores, storeF, today, thisWeek, nextWeek])

  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'
  const hour = Number(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }).format(new Date()))
  const hello = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  const first = (profile?.full_name ?? '').split(/[\s.@]/)[0]
  const greeting = `${hello}${first ? `, ${first.charAt(0).toUpperCase()}${first.slice(1)}` : ''}. ${WEEKDAY_LABELS[weekdayMon0(today)]}, ${dmy(today)}.`

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        title="Visão geral"
        subtitle={greeting}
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
      {(q.loading || lookups.loading) && <><CardsSkeleton count={4} /><TableSkeleton rows={4} cols={5} /></>}

      {view && !q.loading && (
        view.noStores ? (
          <EmptyState title="Ainda não há lojas cadastradas" action={<Link to="/lojas"><Button variant="primary">Cadastrar a primeira loja</Button></Link>}>
            Comece pelo cadastro de lojas; depois turnos, funcionários e cobertura.
          </EmptyState>
        ) : (
          <>
            <section aria-label="Indicadores" className="grid animate-fade-up grid-cols-2 divide-line rounded-card border border-line bg-white shadow-card lg:grid-cols-5 lg:divide-x">
              <Kpi label="Funcionários ativos" value={view.activeEmployees} />
              <Kpi label="Lojas ativas" value={view.activeStores} />
              <Kpi label="Escalas aprovadas" value={view.approved} />
              <Kpi label="Escalas pendentes" value={view.pending} hint="Rascunho ou em revisão" tone="warn" />
              <Kpi label="Dias com déficit" value={view.deficitDays} hint="Cobertura abaixo do mínimo" tone="warn" />
            </section>

            <section aria-labelledby="semanas" className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="semanas" className="text-heading font-semibold">Escalas desta semana e da próxima</h2>
                <p className={`text-body ${view.missingWeeks ? 'font-medium text-warn-fg' : 'text-success-fg'}`}>
                  {view.missingWeeks ? `${view.missingWeeks} ${view.missingWeeks === 1 ? 'loja precisa' : 'lojas precisam'} de escala` : 'Todas as lojas com escala'}
                </p>
              </div>
              {view.weeks.length === 0 ? (
                <EmptyState title="Nenhuma loja ativa" />
              ) : (
                <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {view.weeks.map((w, i) => (
                    <li key={w.store.id} style={stagger(i)} className="animate-fade-up rounded-card border border-line bg-white p-4 shadow-card">
                      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span aria-hidden className="flex size-9 items-center justify-center rounded-control bg-ink text-brand"><StoreIcon className="size-4" /></span>
                        <Link to={`/lojas/${w.store.id}`} className="text-body font-semibold hover:underline">{w.store.name}</Link>
                        <span className="ml-auto flex items-center gap-1 text-caption text-muted-strong">
                          <Users className="size-4" aria-hidden />
                          {w.today !== null ? `${w.today} de ${w.staff} trabalhando hoje` : `${w.staff} ${w.staff === 1 ? 'pessoa' : 'pessoas'} na equipe`}
                        </span>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <WeekCell label="Esta semana" schedule={w.current} storeId={w.store.id} weekStart={thisWeek} />
                        <WeekCell label="Próxima" schedule={w.next} storeId={w.store.id} weekStart={nextWeek} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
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
                <EmptyState title="Nenhuma escala gerada ainda" action={<Link to="/escalas/nova"><Button variant="primary">Gerar a primeira escala</Button></Link>} />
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
        )
      )}
    </div>
  )
}
