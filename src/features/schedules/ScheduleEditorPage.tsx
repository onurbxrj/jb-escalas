import { CalendarDays, Check, Download, MoreHorizontal, Save, ShieldCheck, Undo2, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/app/auth'
import {
  ActionBar,
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  ErrorBox,
  Field,
  Menu,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '@/components/ui'
import { dm, dmy } from '@/domain/calculations/dates'
import type { ExportModelId } from '@/domain/export/types'
import { applyChange, changedKeys, swapEntries } from '@/domain/scheduling/insights'
import { employeeWeekEntries, removeEmployee } from '@/domain/scheduling/manual'
import { STATUS_LABEL } from '@/domain/scheduling/labels'
import type { Entry, GenerationStatus } from '@/domain/scheduling/types'
import { peakMissing } from '@/domain/validation/peaks'
import { selectRule, validateSchedule } from '@/domain/validation/validateSchedule'
import { ExportDialog } from '@/features/exports/ExportDialog'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError, supabase } from '@/lib/supabase'
import { todayInSaoPaulo } from '@/lib/today'
import { addUnavailability, listHolidays } from '@/services/db'
import { buildExportDataset } from '@/services/export/dataset'
import {
  DELETABLE_STATUS,
  approveSchedule,
  cancelSchedule,
  deleteSchedule,
  createRevision,
  loadSchedule,
  persistValidation,
  saveEditedDraft,
  sendToReview,
} from '@/services/schedules'
import { DiagnosticsPanel, STATUS_TONE, generationBadge } from './ScheduleParts'
import { ScheduleWorkspace } from './ScheduleWorkspace'
import { useEntryHistory } from './useEntryHistory'

const EDITABLE = ['rascunho', 'em_revisao']

export function ScheduleEditorPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { isAdmin } = useAuth()
  const lookups = useLookups()
  const q = useAsync(() => loadSchedule(id), [id])
  const holidaysQ = useAsync(listHolidays, [])

  const { entries, change, undo, reset, canUndo } = useEntryHistory()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [approveOpen, setApproveOpen] = useState(false)
  const [justification, setJustification] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [revisionOpen, setRevisionOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [addId, setAddId] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [exportOpen, setExportOpen] = useState(params.get('exportar') === '1')

  useEffect(() => {
    if (q.data) reset(q.data.entries)
  }, [q.data, reset])

  // quem foi incluído agora também precisa ser validado e exportado
  const loaded = q.data
  const memberKey = [...new Set(entries.map((e) => e.employeeId))].sort().join()
  const data = useMemo(() => {
    if (!loaded) return null
    const members = new Set(memberKey.split(','))
    const known = new Set(loaded.ctx.employees.map((e) => e.id))
    const added = loaded.storeEmployees.filter((e) => members.has(e.id) && !known.has(e.id))
    return added.length === 0 ? loaded : { ...loaded, ctx: { ...loaded.ctx, employees: [...loaded.ctx.employees, ...added] } }
  }, [loaded, memberKey])
  const validation = useMemo(() => (data ? validateSchedule(data.ctx, entries, data.range) : null), [data, entries])
  const dirtyKeys = useMemo(() => changedKeys(data?.entries ?? [], entries), [data, entries])
  const dirty = dirtyKeys.size > 0

  const storeName = lookups.stores.find((st) => st.id === data?.schedule.store_id)?.name ?? ''
  const dataset = useMemo(() => {
    if (!data || !validation) return null
    return buildExportDataset({
      loaded: data,
      entries,
      validation,
      storeName,
      departments: lookups.departments,
      roles: lookups.roles,
      shifts: lookups.shifts,
      holidays: holidaysQ.data ?? [],
      today: todayInSaoPaulo(),
    })
  }, [data, validation, entries, storeName, lookups.departments, lookups.roles, lookups.shifts, holidaysQ.data])

  // Ctrl+Z desfaz; aviso do navegador ao sair com alterações não salvas
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        undo()
      }
    }
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [undo, dirty])

  if (q.loading || lookups.loading) {
    return (
      <div className="space-y-4" role="status" aria-label="Carregando escala">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-14" />
        <Skeleton className="h-80" />
      </div>
    )
  }
  if (q.error || !data || !validation || !dataset) return <ErrorBox message={q.error ?? 'Escala não encontrada ou sem permissão.'} onRetry={() => void q.reload()} />

  const s = data.schedule
  const editable = EDITABLE.includes(s.status)
  const dept = (x: string) => lookups.departments.find((d) => d.id === x)?.name ?? '—'
  const roleName = (x: string) => lookups.roles.find((r) => r.id === x)?.name ?? '—'
  const shiftName = (x: string) => data.ctx.shifts.find((sh) => sh.id === x)?.name ?? '—'
  const missingTotal = validation.deficits.reduce((sum, d) => sum + d.missing, 0) + peakMissing(validation.peaks)
  const rulesPending = ((s.rules_snapshot as { rules?: { rhValidated?: boolean }[] } | null)?.rules ?? []).some((r) => !r.rhValidated)
  const gen = generationBadge((s.generation_status as GenerationStatus) ?? 'viavel', data.ctx.coverages.some((c) => c.minCount > 0) || !!data.ctx.peaks?.length)
  const holidayMap = new Map((holidaysQ.data ?? []).filter((h) => h.store_id === null || h.store_id === s.store_id).map((h) => [h.holiday_date, h.name]))
  const snapshot = { conflicts: validation.conflicts, deficits: validation.deficits, peaks: validation.peaks, warnings: validation.warnings }

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  const onApply = async (e: Entry, o: { registerUnavailability: boolean }) => {
    change(applyChange(entries, e))
    if (e.kind === 'indisponivel' && o.registerUnavailability) {
      try {
        await addUnavailability({ employee_id: e.employeeId, kind: 'indisponivel', start_date: e.date, end_date: e.date, note: e.note ?? null })
        toast.success('Indisponibilidade registrada', 'Será respeitada nas próximas escalas.')
      } catch (x) {
        toast.error('Não foi possível registrar no cadastro', friendlyError(x))
      }
    }
  }

  const onSwap = (employeeId: string, date: string, otherId: string) => change(swapEntries(entries, employeeId, date, otherId))

  const members = new Set(entries.map((e) => e.employeeId))
  const available = data.storeEmployees.filter((e) => !members.has(e.id))
  const nameOf = (x: string) => dataset.employees.find((e) => e.id === x)?.name ?? 'Funcionário'

  const addEmployee = () => {
    const emp = available.find((e) => e.id === addId)
    if (!emp) return
    const rule = selectRule(data.ctx.rules, data.range.rangeStart, emp.ruleId)
    if (!rule || (emp.ruleId && rule.id !== emp.ruleId)) return setAddError('Este funcionário usa uma regra que não faz parte desta escala. Crie uma nova escala para incluí-lo.')
    change([...entries, ...employeeWeekEntries(emp, data.ctx.absences, data.range.rangeStart, data.range.rangeEnd)])
    setAddOpen(false)
  }

  const askRemove = (employeeId: string) => {
    if (removeEmployee(entries, employeeId) === entries) return toast.warn('Não foi possível retirar', 'A escala precisa ter ao menos um funcionário.')
    setRemoving(employeeId)
  }

  /** Troca de loja: abre a escala vigente da loja escolhida (ou o assistente, se ainda não houver). */
  const switchStore = async (storeId: string) => {
    if (storeId === s.store_id) return
    if (dirty) {
      toast.warn('Há alterações não salvas', 'Salve ou descarte antes de trocar de loja.')
      return
    }
    const { data: list } = await supabase
      .from('schedules')
      .select('id, status, period_start, period_end')
      .eq('store_id', storeId)
      .is('deleted_at', null)
      .in('status', ['aprovada', 'rascunho', 'em_revisao'])
      .order('period_start', { ascending: false })
      .limit(20)
    const t = todayInSaoPaulo()
    const pick = list?.find((x) => x.status === 'aprovada' && x.period_start <= t && t <= x.period_end) ?? list?.[0]
    navigate(pick ? `/escalas/${pick.id}` : `/escalas/nova?loja=${storeId}`)
  }

  const save = () =>
    run('save', async () => {
      await saveEditedDraft(id, entries, data, snapshot)
      toast.success('Rascunho salvo e validado')
      await q.reload()
    })

  return (
    <div className="space-y-4">
      <PageHeader
        icon={CalendarDays}
        title={storeName || 'Escala'}
        subtitle={`${dmy(s.period_start)} a ${dmy(s.period_end)} · versão ${s.version}`}
        actions={
          <>
            <Badge dot tone={STATUS_TONE[s.status] ?? 'neutral'}>{STATUS_LABEL[s.status]}</Badge>
            {editable && (
              <>
                <Button onClick={undo} disabled={!canUndo} aria-label="Desfazer última alteração" title="Desfazer (Ctrl+Z)">
                  <Undo2 className="size-4" aria-hidden /> <span className="max-sm:sr-only">Desfazer</span>
                </Button>
                <Button
                  loading={busy === 'validate'}
                  onClick={() => run('validate', async () => { if (dirty) await saveEditedDraft(id, entries, data, snapshot); else await persistValidation(id, snapshot); toast.success(snapshot.conflicts.length ? 'Validação concluída com violações' : 'Validação concluída'); await q.reload() })}
                >
                  <ShieldCheck className="size-4" aria-hidden /> <span>Validar</span>
                </Button>
                <Button variant={dirty ? 'primary' : 'secondary'} loading={busy === 'save'} disabled={!dirty} onClick={() => void save()}>
                  <Save className="size-4" aria-hidden /> <span>Salvar rascunho</span>
                </Button>
                {isAdmin && (
                  <Button variant={dirty ? 'secondary' : 'primary'} disabled={dirty || !s.validated_at} onClick={() => setApproveOpen(true)} title={dirty ? 'Salve as alterações antes de aprovar' : !s.validated_at ? 'Valide a escala antes de aprovar' : undefined}>
                    <Check className="size-4" aria-hidden /> <span>Aprovar</span>
                  </Button>
                )}
              </>
            )}
            {editable && (
              <Button onClick={() => { setAddId(''); setAddError(null); setAddOpen(true) }}>
                <UserPlus className="size-4" aria-hidden /> <span>Incluir funcionário</span>
              </Button>
            )}
            {s.status === 'aprovada' && <Button variant="primary" onClick={() => setRevisionOpen(true)}>Criar nova versão</Button>}
            <Button onClick={() => setExportOpen(true)}><Download className="size-4" aria-hidden /> <span>Exportar</span></Button>
            <Menu
              label="Mais ações"
              trigger={<MoreHorizontal className="size-5" aria-hidden />}
              items={[
                ...(editable && s.status === 'rascunho' ? [{ label: 'Enviar para revisão', onSelect: () => void run('review', async () => { await sendToReview(id); toast.success('Enviada para revisão'); await q.reload() }) }] : []),
                ...(editable && dirty ? [{ label: 'Descartar alterações não salvas', onSelect: () => setDiscardOpen(true) }] : []),
                ...(editable ? [{ label: 'Cancelar escala', danger: true, onSelect: () => setCancelOpen(true) }] : []),
                ...(DELETABLE_STATUS.includes(s.status) ? [{ label: 'Excluir escala', danger: true, onSelect: () => setDeleteOpen(true) }] : []),
                { label: 'Nova escala', onSelect: () => navigate('/escalas/nova') },
              ]}
            />
          </>
        }
      />

      <div className="space-y-2">
        {error && <ErrorBox message={error} />}
        {!dirty && editable && !s.validated_at && <Alert tone="warn" title="Validação pendente">Clique em “Validar” antes de aprovar.</Alert>}
        {rulesPending && <Alert tone="warn" title="Regras trabalhistas não validadas pelo RH">Esta escala pode ser salva como rascunho, mas não pode ser aprovada oficialmente.</Alert>}
        {s.status === 'aprovada' && <Alert tone="success" title="Escala aprovada">Ela não pode ser alterada diretamente. Para ajustar, crie uma nova versão em rascunho; a versão aprovada continua válida até a nova ser aprovada.</Alert>}
        {validation.conflicts.length > 0 && <Alert tone="danger" title={`${validation.conflicts.length} violação(ões) de regra obrigatória`}>Os dias com conflito estão destacados em vermelho na grade. <a href="#diagnostico" className="font-semibold underline">Ver o que corrigir</a></Alert>}
        <div className="flex flex-wrap items-center gap-2 text-body">
          <Badge tone={gen.tone}>Geração: {gen.label}</Badge>
          {editable && !dirty && <span className="num text-muted-strong">Salvo em {new Date(s.updated_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>}
          {s.approved_at && <span className="text-muted-strong">Aprovada em {new Date(s.approved_at).toLocaleString('pt-BR')}{dataset.approvedBy ? ` por ${dataset.approvedBy}` : ''}</span>}
          {s.justification && <span className="text-muted-strong">Justificativa: {s.justification}</span>}
        </div>
      </div>

      <ScheduleWorkspace
        employees={dataset.employees.map((e) => ({ id: e.id, name: e.name, role: e.role, department: e.department }))}
        entries={entries}
        ctx={data.ctx}
        validation={validation}
        rangeStart={data.range.rangeStart}
        rangeEnd={data.range.rangeEnd}
        periodStart={s.period_start}
        periodEnd={s.period_end}
        today={todayInSaoPaulo()}
        holidays={holidayMap}
        deptName={dept}
        roleName={roleName}
        storeName={storeName}
        storeSelect={lookups.stores.length > 1 ? { value: s.store_id, options: lookups.stores.filter((x) => x.active || x.id === s.store_id).map((x) => ({ id: x.id, name: x.name })), onChange: (v) => void switchStore(v) } : undefined}
        dirtyKeys={dirtyKeys}
        edit={editable ? { onApply: (e, o) => void onApply(e, o), onSwap, onChange: change, onRemove: askRemove, brushShifts: data.ctx.shifts.filter((x) => lookups.shifts.some((l) => l.id === x.id && l.active)) } : undefined}
      />

      <DiagnosticsPanel conflicts={validation.conflicts} deficits={validation.deficits} peaks={validation.peaks} warnings={validation.warnings} names={{ shift: shiftName, dept }} label={dm} />

      {dirty && (
        <ActionBar>
          <p role="status" className="text-body font-semibold">{dirtyKeys.size} alteração(ões) não salva(s)</p>
          <span className="flex gap-2">
            <Button onClick={() => setDiscardOpen(true)}>Descartar</Button>
            <Button variant="primary" loading={busy === 'save'} onClick={() => void save()}><Save className="size-4" aria-hidden /> Salvar agora</Button>
          </span>
        </ActionBar>
      )}

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} dataset={dataset} initialModel={(params.get('modelo') as ExportModelId | null) ?? 'semanal'} />

      <Modal open={approveOpen} title="Aprovar escala" onClose={() => setApproveOpen(false)}>
        <div className="space-y-3 text-body">
          {validation.conflicts.length > 0 && <ErrorBox message={`Há ${validation.conflicts.length} violação(ões) obrigatória(s). Corrija antes de aprovar.`} />}
          {rulesPending && <ErrorBox message="Há regras trabalhistas não validadas pelo RH. A aprovação oficial está bloqueada até a validação em Configurações." />}
          {missingTotal > 0 && (
            <>
              <p>Há <strong>{missingTotal}</strong> posto(s) sem cobertura (déficit operacional). Para aprovar, registre a justificativa (mínimo de 10 caracteres).</p>
              <Field label="Justificativa">{(fid) => <Textarea id={fid} value={justification} onChange={(e) => setJustification(e.target.value)} />}</Field>
            </>
          )}
          {missingTotal === 0 && validation.conflicts.length === 0 && !rulesPending && <p>Após aprovada, a escala não poderá ser alterada diretamente; mudanças geram uma nova versão.</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setApproveOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={busy === 'approve'} disabled={validation.conflicts.length > 0 || rulesPending || (missingTotal > 0 && justification.trim().length < 10)} onClick={() => run('approve', async () => { await approveSchedule(id, justification.trim() || null); setApproveOpen(false); toast.success('Escala aprovada'); await q.reload() })}>Aprovar escala</Button>
          </div>
        </div>
      </Modal>
      <Modal open={addOpen} title="Incluir funcionário" onClose={() => setAddOpen(false)}>
        <div className="space-y-3 text-body">
          {addError && <ErrorBox message={addError} />}
          {available.length === 0 ? (
            <p>Todos os funcionários ativos da loja já estão nesta escala.</p>
          ) : (
            <Field label="Funcionário" hint="Entra com folga em todos os dias, exceto férias e afastamentos cadastrados.">
              {(fid) => (
                <Select id={fid} value={addId} onChange={(e) => { setAddId(e.target.value); setAddError(null) }}>
                  <option value="">Selecione…</option>
                  {available.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </Select>
              )}
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAddOpen(false)}>Cancelar</Button>
            <Button variant="primary" disabled={!addId} onClick={addEmployee}>Incluir</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={removing !== null} danger title="Retirar da escala" message={removing && `${nameOf(removing)} sai desta escala, com todos os dias. O cadastro não muda.`} confirmLabel="Retirar" onCancel={() => setRemoving(null)} onConfirm={() => { if (removing) change(removeEmployee(entries, removing)); setRemoving(null) }} />
      <ConfirmDialog open={cancelOpen} danger title="Cancelar escala" message="A escala será marcada como cancelada e não poderá mais ser editada." confirmLabel="Cancelar escala" onCancel={() => setCancelOpen(false)} onConfirm={() => run('cancel', async () => { await cancelSchedule(id); setCancelOpen(false); toast.success('Escala cancelada'); await q.reload() })} />
      <ConfirmDialog open={revisionOpen} title="Criar nova versão" message="Será criado um novo rascunho a partir desta escala aprovada. A versão aprovada continua válida até a nova ser aprovada." confirmLabel="Criar versão" onCancel={() => setRevisionOpen(false)} onConfirm={() => run('revision', async () => { const nid = await createRevision(id); setRevisionOpen(false); toast.success('Nova versão criada'); navigate(`/escalas/${nid}`) })} />
      <ConfirmDialog open={deleteOpen} danger loading={busy === 'delete'} title="Excluir escala" message="A escala sairá da lista e não poderá mais ser editada. Escalas aprovadas não são afetadas." confirmLabel="Excluir escala" onCancel={() => setDeleteOpen(false)} onConfirm={() => run('delete', async () => { await deleteSchedule(id); setDeleteOpen(false); toast.success('Escala excluída'); navigate('/escalas') })} />
      <ConfirmDialog open={discardOpen} danger title="Descartar alterações" message={`As ${dirtyKeys.size} alterações não salvas serão perdidas.`} confirmLabel="Descartar" onCancel={() => setDiscardOpen(false)} onConfirm={() => { reset(data.entries); setDiscardOpen(false) }} />
    </div>
  )
}
