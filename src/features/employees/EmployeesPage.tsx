import { MoreHorizontal, Plus, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBox, Input, Menu, Modal, PageHeader, Pagination, Select, TableSkeleton, tableCls, useToast } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { formatDuration } from '@/domain/calculations/time'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { todayInSaoPaulo } from '@/lib/today'
import { listEmployees, listFloaterIds, listUnavailability, setEmployeeStatus } from '@/services/db'
import type { EmployeeRow, UnavailabilityRow } from '@/services/db'
import { AbsencesDialog, KIND_LABEL, ScheduleDialog, TransferDialog } from './EmployeeDialogs'
import { EmployeeForm } from './EmployeeForm'

const PAGE_SIZE = 15
type SortKey = 'nome' | 'loja' | 'jornada'

export function EmployeesPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const lookups = useLookups()
  const q = useAsync(async () => { const [employees, absences, floaters] = await Promise.all([listEmployees(), listUnavailability(), listFloaterIds()]); return { employees, absences, floaters } }, [])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ativo')
  const [sort, setSort] = useState<SortKey>('nome')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<EmployeeRow | 'new' | null>(params.get('novo') === '1' ? 'new' : null)
  const [absFor, setAbsFor] = useState<EmployeeRow | null>(null)
  const [transferFor, setTransferFor] = useState<EmployeeRow | null>(null)
  const [scheduleFor, setScheduleFor] = useState<EmployeeRow | null>(null)
  const [toggle, setToggle] = useState<EmployeeRow | null>(null)

  const storeF = params.get('loja') ?? ''
  const deptF = params.get('setor') ?? ''
  const roleF = params.get('funcao') ?? ''
  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p, { replace: true })
  }

  const today = todayInSaoPaulo()
  const currentAbsence = useMemo(() => {
    const m = new Map<string, UnavailabilityRow>()
    for (const a of q.data?.absences ?? []) if (a.start_date <= today && today <= a.end_date) m.set(a.employee_id, a)
    return m
  }, [q.data, today])

  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? '—'
  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'

  const rows = useMemo(() => {
    const list = (q.data?.employees ?? []).filter(
      (e) =>
        (!storeF || e.store_id === storeF) &&
        (!deptF || e.department_id === deptF) &&
        (!roleF || e.job_role_id === roleF) &&
        (!status || e.status === status) &&
        e.full_name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    const by: Record<SortKey, (a: EmployeeRow, b: EmployeeRow) => number> = {
      nome: (a, b) => a.full_name.localeCompare(b.full_name, 'pt-BR'),
      loja: (a, b) => storeName(a.store_id).localeCompare(storeName(b.store_id), 'pt-BR') || a.full_name.localeCompare(b.full_name, 'pt-BR'),
      jornada: (a, b) => b.weekly_minutes - a.weekly_minutes || a.full_name.localeCompare(b.full_name, 'pt-BR'),
    }
    return [...list].sort(by[sort])
  }, [q.data, storeF, deptF, roleF, status, search, sort, lookups.stores]) // eslint-disable-line react-hooks/exhaustive-deps

  // volta à primeira página quando os filtros mudam
  useEffect(() => setPage(1), [storeF, deptF, roleF, status, search, sort])
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return (
    <div>
      <PageHeader
        icon={Users}
        title="Funcionários"
        subtitle="Cadastro, jornada, ausências e transferências."
        actions={<Button variant="primary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Novo funcionário</Button>}
      />
      <PageHelp topic="funcionarios" />

      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-6">
        <Input aria-label="Pesquisar por nome" placeholder="Pesquisar por nome" className="col-span-2" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Filtrar por loja" value={storeF} onChange={(e) => setParam('loja', e.target.value)}>
          <option value="">Todas as lojas</option>
          {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por setor" value={deptF} onChange={(e) => setParam('setor', e.target.value)}>
          <option value="">Todos os setores</option>
          {lookups.departments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select aria-label="Filtrar por situação" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todas as situações</option>
          <option value="ativo">Ativos</option>
          <option value="inativo">Inativos</option>
        </Select>
        <Select aria-label="Ordenar por" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="nome">Ordenar: nome</option>
          <option value="loja">Ordenar: loja</option>
          <option value="jornada">Ordenar: jornada</option>
        </Select>
      </div>

      {q.error && <ErrorBox message={q.error} onRetry={() => void q.reload()} />}
      {(q.loading || lookups.loading) && <TableSkeleton rows={8} cols={6} />}
      {!q.loading && !q.error && rows.length === 0 && (
        <EmptyState title="Nenhum funcionário encontrado" action={<Button variant="primary" onClick={() => setEditing('new')}>Cadastrar funcionário</Button>}>
          Ajuste os filtros ou cadastre um novo funcionário.
        </EmptyState>
      )}
      {!q.loading && pageRows.length > 0 && (
        <>
          <div className={tableCls.wrap}>
            <table className={`${tableCls.table} ${tableCls.cards}`}>
              <thead>
                <tr>
                  {['Nome', 'Loja', 'Setor / Função', 'Jornada', 'Turno', 'Situação'].map((h) => <th key={h} className={tableCls.th}>{h}</th>)}
                  <th className={tableCls.th}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((e) => {
                  const abs = currentAbsence.get(e.id)
                  const shift = lookups.shifts.find((s) => s.id === e.default_shift_id)
                  return (
                    <tr key={e.id} className="hover:bg-surface">
                      <td className={tableCls.td}>
                        <button type="button" className="text-left font-medium hover:underline" onClick={() => setEditing(e)}>{e.full_name}</button>
                        {q.data?.floaters.has(e.id) && <> <Badge tone="info">Folguista</Badge></>}
                        {e.registration && <span className="block text-caption text-muted-strong">Matrícula {e.registration}</span>}
                      </td>
                      <td data-label="Loja" className={tableCls.td}>{storeName(e.store_id)}</td>
                      <td className={tableCls.td}>
                        {name(lookups.departments, e.department_id)}
                        <span className="block text-caption text-muted-strong">{name(lookups.roles, e.job_role_id)}</span>
                      </td>
                      <td data-label="Jornada" className={`${tableCls.td} num`}>
                        {formatDuration(e.weekly_minutes)}/sem
                        <span className="block text-caption text-muted-strong">5x2 · folga {e.day_off_type}{e.fixed_days_off.length > 0 && ` (${e.fixed_days_off.map((d) => WEEKDAY_LABELS[d]?.slice(0, 3)).join(', ')})`}</span>
                      </td>
                      <td data-label="Turno" className={tableCls.td}>{shift ? <>{shift.name}<span className="num block text-caption text-muted-strong">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</span></> : '—'}</td>
                      <td className={tableCls.td}>
                        {e.status === 'inativo' ? <Badge>Inativo</Badge> : abs ? <Badge tone={abs.kind === 'ferias' ? 'info' : abs.kind === 'afastamento' ? 'purple' : 'warn'}>{KIND_LABEL[abs.kind as keyof typeof KIND_LABEL]} até {abs.end_date.split('-').reverse().join('/')}</Badge> : <Badge tone="ok">Ativo</Badge>}
                      </td>
                      <td data-actions className={`${tableCls.td} text-right`}>
                        <Menu
                          label={`Ações de ${e.full_name}`}
                          trigger={<MoreHorizontal className="size-5" aria-hidden />}
                          items={[
                            { label: 'Editar', onSelect: () => setEditing(e) },
                            { label: 'Ver jornada e escala', onSelect: () => setScheduleFor(e) },
                            { label: 'Ausências e indisponibilidades', onSelect: () => setAbsFor(e) },
                            { label: 'Transferir de loja', onSelect: () => setTransferFor(e) },
                            { label: e.status === 'inativo' ? 'Reativar' : 'Inativar', danger: e.status !== 'inativo', onSelect: () => setToggle(e) },
                          ]}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPage={setPage} />
        </>
      )}

      <Modal open={editing !== null} title={editing === 'new' ? 'Novo funcionário' : 'Editar funcionário'} onClose={() => setEditing(null)} wide>
        {editing !== null && (
          <EmployeeForm
            lookups={lookups}
            employee={editing === 'new' ? null : editing}
            defaultStore={storeF}
            onCancel={() => setEditing(null)}
            onOpenAbsences={editing !== 'new' ? () => { const e = editing; setEditing(null); setAbsFor(e) } : undefined}
            onDone={() => { setEditing(null); toast.success('Funcionário salvo'); void q.reload() }}
          />
        )}
      </Modal>
      <Modal open={absFor !== null} title={`Ausências — ${absFor?.full_name ?? ''}`} onClose={() => { setAbsFor(null); void q.reload() }} wide>
        {absFor && <AbsencesDialog employee={absFor} onClose={() => { setAbsFor(null); void q.reload() }} />}
      </Modal>
      <Modal open={scheduleFor !== null} title={`Jornada e escala — ${scheduleFor?.full_name ?? ''}`} onClose={() => setScheduleFor(null)}>
        {scheduleFor && <ScheduleDialog employee={scheduleFor} onClose={() => setScheduleFor(null)} />}
      </Modal>
      <Modal open={transferFor !== null} title={`Transferir — ${transferFor?.full_name ?? ''}`} onClose={() => setTransferFor(null)}>
        {transferFor && <TransferDialog employee={transferFor} stores={lookups.stores} onCancel={() => setTransferFor(null)} onDone={() => { setTransferFor(null); toast.success('Funcionário transferido'); void q.reload() }} />}
      </Modal>
      <ConfirmDialog
        open={toggle !== null}
        title={toggle?.status === 'inativo' ? 'Reativar funcionário' : 'Inativar funcionário'}
        message={toggle?.status === 'inativo' ? 'O funcionário volta a participar das novas escalas.' : 'O funcionário deixa de participar de novas escalas. O histórico é preservado.'}
        confirmLabel={toggle?.status === 'inativo' ? 'Reativar' : 'Inativar'}
        danger={toggle?.status !== 'inativo'}
        onCancel={() => setToggle(null)}
        onConfirm={async () => {
          if (!toggle) return
          try {
            await setEmployeeStatus(toggle.id, toggle.status === 'inativo' ? 'ativo' : 'inativo')
            toast.success(toggle.status === 'inativo' ? 'Funcionário reativado' : 'Funcionário inativado')
          } catch (e) {
            toast.error('Não foi possível alterar', friendlyError(e))
          }
          setToggle(null)
          void q.reload()
        }}
      />
    </div>
  )
}
