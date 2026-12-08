import { CalendarPlus, CheckCircle2, ChevronRight, Circle, Clock, Store as StoreIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/app/auth'
import { Badge, Button, Card, EmptyState, ErrorBox, Modal, PageHeader, Skeleton, useToast } from '@/components/ui'
import { WEEKDAY_LABELS, dmy, startOfWeek } from '@/domain/calculations/dates'
import { STATUS_LABEL } from '@/domain/scheduling/labels'
import { STATUS_TONE } from '@/features/schedules/ScheduleParts'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { getStore, listCoverage, listEmployees, listStoreHours } from '@/services/db'
import { floaterLine } from '@/features/schedules/floaterText'
import { todayInSaoPaulo } from '@/lib/today'
import { listSchedules, storeFloaters } from '@/services/schedules'
import { StoreHoursForm } from './StoreHours'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function StoreDetailPage() {
  const { id = '' } = useParams()
  const lookups = useLookups()
  const { isAdmin } = useAuth()
  const toast = useToast()
  const [editingHours, setEditingHours] = useState(false)
  const q = useAsync(async () => {
    const [store, hours, employees, coverage, schedules, floaters] = await Promise.all([getStore(id), listStoreHours(id), listEmployees(id), listCoverage(id), listSchedules(id), storeFloaters(id, startOfWeek(todayInSaoPaulo()))])
    return { store, hours, employees, coverage, schedules, floaters }
  }, [id])

  if (q.loading || lookups.loading) return <div role="status" aria-label="Carregando loja" className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-48" /></div>
  if (q.error || !q.data) return <ErrorBox message={q.error ?? 'Loja não encontrada ou sem permissão.'} onRetry={() => void q.reload()} />
  const { store, hours, employees, coverage, schedules, floaters } = q.data
  const ownFloaters = floaters.filter((f) => f.here === 'origem')
  const visitors = floaters.filter((f) => f.here === 'coberta')

  const deptName = (deptId: string) => lookups.departments.find((d) => d.id === deptId)?.name ?? '—'
  const byDept = new Map<string, number>()
  for (const e of employees) if (e.status === 'ativo') byDept.set(e.department_id, (byDept.get(e.department_id) ?? 0) + 1)
  const active = employees.filter((e) => e.status === 'ativo').length
  const shifts = lookups.shifts.filter((s) => s.store_id === id && s.active && !s.deleted_at).length
  const posts = new Set(coverage.filter((c) => c.min_count > 0).map((c) => `${c.department_id}|${c.job_role_id}|${c.shift_id}`)).size

  const steps = [
    { done: shifts > 0, title: 'Turnos', text: shifts ? plural(shifts, 'turno ativo', 'turnos ativos') : 'Cadastre os horários de trabalho', to: `/turnos?loja=${id}` },
    { done: active > 0, title: 'Funcionários', text: active ? plural(active, 'funcionário ativo', 'funcionários ativos') : 'Cadastre a equipe da loja', to: `/funcionarios?loja=${id}` },
    { done: posts > 0, title: 'Cobertura mínima', text: posts ? plural(posts, 'posto configurado', 'postos configurados') : 'Diga quantas pessoas cada turno precisa', to: `/lojas/${id}/cobertura` },
    { done: schedules.length > 0, title: 'Escalas', text: schedules.length ? plural(schedules.length, 'escala', 'escalas') : 'Gere a primeira escala', to: schedules.length ? `/escalas?loja=${id}` : `/escalas/nova?loja=${id}` },
  ]
  const next = steps.findIndex((s) => !s.done)

  return (
    <div className="space-y-4">
      <PageHeader
        icon={StoreIcon}
        title={store.name}
        subtitle={`Código ${store.code}${store.manager_name ? ` · Responsável: ${store.manager_name}` : ''}`}
        actions={
          <>
            <Badge dot tone={store.active ? 'ok' : 'neutral'}>{store.active ? 'Ativa' : 'Inativa'}</Badge>
            {store.active && <Link to={`/escalas/nova?loja=${id}`}><Button variant="primary"><CalendarPlus className="size-4" aria-hidden /> Nova escala</Button></Link>}
          </>
        }
      />

      <Card>
        <h2 className="mb-2 text-heading font-semibold">Preparação da loja</h2>
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title}>
              <Link to={s.to} className={`flex min-h-16 items-center gap-3 rounded-control border px-3 py-2 hover:border-ink ${i === next ? 'border-ink bg-brand-soft' : 'border-line'}`}>
                {s.done ? <CheckCircle2 className="size-5 shrink-0 text-success-fg" aria-label="Concluído" /> : <Circle className="size-5 shrink-0 text-muted" aria-label="Pendente" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold">{s.title}</span>{' '}
                  <span className="block text-caption text-muted-strong">{i === next ? `Próximo passo: ${s.text.charAt(0).toLowerCase()}${s.text.slice(1)}` : s.text}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-heading font-semibold">Horário de funcionamento</h2>
            {isAdmin && (
              <Button size="sm" onClick={() => setEditingHours(true)}>
                <Clock className="size-4" aria-hidden /> Editar horário
              </Button>
            )}
          </div>
          <dl className="divide-y divide-line text-body">
            {WEEKDAY_LABELS.map((label, wd) => {
              const h = hours.find((x) => x.weekday === wd)
              return (
                <div key={label} className="flex justify-between py-1.5">
                  <dt>{label}</dt>
                  <dd className={`num ${h?.is_open ? 'font-medium' : 'text-muted-strong'}`}>{h?.is_open ? `${h.open_time?.slice(0, 5)} às ${h.close_time?.slice(0, 5)}` : 'Fechada'}</dd>
                </div>
              )
            })}
          </dl>
        </Card>
        <Card>
          <h2 className="mb-2 text-heading font-semibold">Equipe por setor</h2>
          {byDept.size === 0 ? (
            <EmptyState title="Nenhum funcionário ativo" action={<Link className="font-semibold underline" to={`/funcionarios?loja=${id}&novo=1`}>Cadastrar funcionário</Link>} />
          ) : (
            <dl className="divide-y divide-line text-body">
              {[...byDept].sort((a, b) => deptName(a[0]).localeCompare(deptName(b[0]), 'pt-BR')).map(([dept, n]) => (
                <div key={dept} className="flex justify-between py-1.5">
                  <dt>{deptName(dept)}</dt>
                  <dd className="num font-medium">{plural(n, 'pessoa', 'pessoas')}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>

      {floaters.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-heading font-semibold">Folguistas</h2>
          {visitors.length > 0 && (
            <div>
              <h3 className="mb-1 text-body font-medium">Folguistas que cobrem esta loja</h3>
              <ul className="space-y-0.5 text-body">{visitors.map((f) => <li key={f.id}>{floaterLine(f)}</li>)}</ul>
            </div>
          )}
          {ownFloaters.length > 0 && (
            <div>
              <h3 className="mb-1 text-body font-medium">Folguistas desta loja</h3>
              <ul className="space-y-0.5 text-body">{ownFloaters.map((f) => <li key={f.id}>{floaterLine(f)}</li>)}</ul>
            </div>
          )}
          <p className="text-caption text-muted-strong">Gere primeiro as lojas cobertas e depois a loja de origem: assim a semana do folguista fecha sem sobra nem falta.</p>
        </Card>
      )}

      <Modal open={editingHours} title={`Editar horário · ${store.name}`} onClose={() => setEditingHours(false)} wide>
        {editingHours && (
          <StoreHoursForm
            storeId={id}
            onCancel={() => setEditingHours(false)}
            onDone={() => {
              setEditingHours(false)
              toast.success('Horário salvo')
              void q.reload()
            }}
          />
        )}
      </Modal>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-heading font-semibold">Escalas recentes</h2>
          {schedules.length > 0 && <Link to={`/escalas?loja=${id}`} className="text-body font-medium underline">Ver todas</Link>}
        </div>
        {schedules.length === 0 ? (
          <EmptyState title="Nenhuma escala gerada para esta loja" action={<Link className="font-semibold underline" to={`/escalas/nova?loja=${id}`}>Gerar a primeira escala</Link>} />
        ) : (
          <ul className="divide-y divide-line text-body">
            {schedules.slice(0, 6).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link className="num font-medium hover:underline" to={`/escalas/${s.id}`}>{dmy(s.period_start)} a {dmy(s.period_end)} <span className="font-normal text-muted-strong">versão {s.version}</span></Link>
                <Badge dot tone={STATUS_TONE[s.status] ?? 'neutral'}>{STATUS_LABEL[s.status]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
