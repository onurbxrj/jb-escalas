import { Check, Copy, FileDown, Printer, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '@/app/auth'
import { Badge, Button, ConfirmDialog, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '@/components/ui'
import { formatHHMM, parseHHMM } from '@/domain/calculations/time'
import { buildPrintModel, buildWhatsAppSummary, dmy } from '@/domain/scheduling/documents'
import type { Entry } from '@/domain/scheduling/types'
import { validateSchedule } from '@/domain/validation/validateSchedule'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { todayInSaoPaulo } from '@/lib/today'
import { friendlyError, supabase } from '@/lib/supabase'
import {
  STATUS_LABEL,
  approveSchedule,
  cancelSchedule,
  createRevision,
  loadSchedule,
  persistValidation,
  saveEditedDraft,
} from '@/services/schedules'
import { PrintSheet } from './PrintSheet'
import { DiagnosticsPanel, GENERATION_LABEL, ScheduleViewer } from './ScheduleParts'
import type { GenerationStatus } from '@/domain/scheduling/types'

const EDITABLE = ['rascunho', 'em_revisao']
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

function CellEditor({
  entry,
  employeeName,
  date,
  others,
  shifts,
  onApply,
  onSwap,
  onClose,
}: {
  entry: Entry
  employeeName: string
  date: string
  others: { id: string; name: string }[]
  shifts: { id: string; name: string; start: number; end: number; breakMinutes: number }[]
  onApply: (e: Entry) => void
  onSwap: (otherId: string) => void
  onClose: () => void
}) {
  const [kind, setKind] = useState<'trabalho' | 'folga'>(entry.kind === 'trabalho' ? 'trabalho' : 'folga')
  const [shiftId, setShiftId] = useState(entry.shiftId ?? shifts[0]?.id ?? '')
  const [start, setStart] = useState(entry.start !== undefined ? formatHHMM(entry.start) : '')
  const [end, setEnd] = useState(entry.end !== undefined ? formatHHMM(entry.end) : '')
  const [brk, setBrk] = useState(String(entry.breakMinutes ?? 60))
  const [note, setNote] = useState(entry.note ?? '')
  const [other, setOther] = useState('')
  const [err, setErr] = useState<string | null>(null)

  function pickShift(id: string) {
    setShiftId(id)
    const s = shifts.find((x) => x.id === id)
    if (s) {
      setStart(formatHHMM(s.start))
      setEnd(formatHHMM(s.end))
      setBrk(String(s.breakMinutes))
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{employeeName} — {dm(date)}. O sistema destaca qualquer conflito imediatamente.</p>
      <Field label="Situação do dia">
        {(id) => (
          <Select id={id} value={kind} onChange={(e) => { const k = e.target.value as 'trabalho' | 'folga'; setKind(k); if (k === 'trabalho' && !start) pickShift(shiftId) }}>
            <option value="trabalho">Trabalho</option>
            <option value="folga">Folga</option>
          </Select>
        )}
      </Field>
      {kind === 'trabalho' && (
        <>
          <Field label="Turno">
            {(id) => (
              <Select id={id} value={shiftId} onChange={(e) => pickShift(e.target.value)}>
                {shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({formatHHMM(s.start)}–{formatHHMM(s.end)})</option>)}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Entrada">{(id) => <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Saída">{(id) => <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
            <Field label="Intervalo (min)">{(id) => <Input id={id} type="number" value={brk} onChange={(e) => setBrk(e.target.value)} />}</Field>
          </div>
        </>
      )}
      <Field label="Observação">{(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      {err && <ErrorBox message={err} />}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancelar</Button>
        <Button
          variant="primary"
          onClick={() => {
            try {
              if (kind === 'folga') return onApply({ employeeId: entry.employeeId, date, kind: 'folga', note: note.trim() || undefined })
              const s = parseHHMM(start), e = parseHHMM(end)
              if (e <= s) throw new Error('A saída deve ser depois da entrada (turnos no mesmo dia).')
              onApply({ employeeId: entry.employeeId, date, kind: 'trabalho', shiftId, start: s, end: e, breakMinutes: Math.max(0, Math.floor(Number(brk) || 0)), note: note.trim() || undefined })
            } catch (x) { setErr((x as Error).message) }
          }}
        >Aplicar</Button>
      </div>
      <div className="border-t pt-3">
        <Field label="Trocar este dia com outro funcionário" hint="Troca a situação do dia (folga/turno) entre os dois.">
          {(id) => (
            <div className="flex gap-2">
              <Select id={id} value={other} onChange={(e) => setOther(e.target.value)}>
                <option value="">Selecione…</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
              <Button disabled={!other} onClick={() => onSwap(other)}>Trocar</Button>
            </div>
          )}
        </Field>
      </div>
    </div>
  )
}

export function ScheduleEditorPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const lookups = useLookups()
  const q = useAsync(() => loadSchedule(id), [id])
  const store = useAsync(async () => {
    if (!q.data) return null
    const { data } = await supabase.from('stores').select('name').eq('id', q.data.schedule.store_id).single()
    const approver = q.data.schedule.approved_by
    const ap = approver ? (await supabase.from('profiles').select('full_name').eq('id', approver).maybeSingle()).data : null
    return { storeName: data?.name ?? '', approverName: ap?.full_name ?? null }
  }, [q.data?.schedule.id, q.data?.schedule.approved_by])

  const [entries, setEntries] = useState<Entry[]>([])
  const [dirty, setDirty] = useState(false)
  const [selected, setSelected] = useState<{ employeeId: string; date: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [approveOpen, setApproveOpen] = useState(false)
  const [justification, setJustification] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [revisionOpen, setRevisionOpen] = useState(false)

  useEffect(() => {
    if (q.data) {
      setEntries(q.data.entries)
      setDirty(false)
      setSelected(null)
    }
  }, [q.data])

  const data = q.data
  const validation = useMemo(
    () => (data ? validateSchedule(data.ctx, entries, data.range) : null),
    [data, entries],
  )

  if (q.loading || lookups.loading) return <Spinner />
  if (q.error || !data || !validation) return <ErrorBox message={q.error ?? 'Escala não encontrada ou sem permissão.'} onRetry={() => void q.reload()} />

  const s = data.schedule
  const editable = EDITABLE.includes(s.status)
  const dept = (x: string) => lookups.departments.find((d) => d.id === x)?.name ?? '—'
  const shiftName = (x: string) => data.ctx.shifts.find((sh) => sh.id === x)?.name ?? '—'
  const deptOfEmp = (eid: string) => dept(data.ctx.employees.find((e) => e.id === eid)?.departmentId ?? '')
  const employees = [...data.names].map(([eid, name]) => ({ id: eid, name, department: deptOfEmp(eid) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const snapshot = { conflicts: validation.conflicts, deficits: validation.deficits, warnings: validation.warnings }
  const missingTotal = validation.deficits.reduce((sum, d) => sum + d.missing, 0)
  const rulesPending = ((s.rules_snapshot as { rules?: { rhValidated?: boolean }[] } | null)?.rules ?? []).some((r) => !r.rhValidated)
  const gen = GENERATION_LABEL[(s.generation_status as GenerationStatus) ?? 'viavel']

  const docInput = () => ({
    company: 'Grupo JB Pescados',
    storeName: store.data?.storeName ?? '',
    periodStart: s.period_start,
    periodEnd: s.period_end,
    version: s.version,
    issuedAt: todayInSaoPaulo(),
    approvedBy: s.status === 'aprovada' ? (store.data?.approverName ?? 'Administrador') : null,
    employees,
    entries,
  })

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    setInfo(null)
    try { await fn() } catch (e) { setError(friendlyError(e)) } finally { setBusy(null) }
  }

  const apply = (e: Entry) => {
    setEntries((all) => all.map((x) => (x.employeeId === e.employeeId && x.date === e.date ? e : x)))
    setDirty(true)
    setSelected(null)
  }
  const swap = (otherId: string) => {
    if (!selected) return
    const a = entries.find((x) => x.employeeId === selected.employeeId && x.date === selected.date)
    const b = entries.find((x) => x.employeeId === otherId && x.date === selected.date)
    if (!a || !b) return
    setEntries((all) =>
      all.map((x) => {
        if (x === a) return { ...b, employeeId: a.employeeId }
        if (x === b) return { ...a, employeeId: b.employeeId }
        return x
      }),
    )
    setDirty(true)
    setSelected(null)
  }

  const save = () =>
    run('save', async () => {
      await saveEditedDraft(id, entries, data.names, data.ctx, snapshot)
      setInfo('Rascunho salvo e validado.')
      await q.reload()
    })

  const openCell = (employeeId: string, date: string) => {
    const e = entries.find((x) => x.employeeId === employeeId && x.date === date)
    if (e && e.kind !== 'trabalho' && e.kind !== 'folga') {
      setInfo(null)
      setError('Este dia é uma ausência registrada no cadastro (férias, afastamento ou indisponibilidade) e não pode ser editado aqui. Ajuste em Funcionários → Ausências e gere a escala novamente.')
      return
    }
    setError(null)
    setSelected({ employeeId, date })
  }

  const sel = selected ? entries.find((e) => e.employeeId === selected.employeeId && e.date === selected.date) : undefined

  return (
    <div className="space-y-4">
      <div className="no-print">
        <PageHeader
          title={`${store.data?.storeName ?? 'Escala'} — ${dmy(s.period_start)} a ${dmy(s.period_end)}`}
          subtitle={`Versão ${s.version}`}
          actions={<Badge tone={s.status === 'aprovada' ? 'ok' : s.status === 'rascunho' || s.status === 'em_revisao' ? 'warn' : 'neutral'}>{STATUS_LABEL[s.status]}</Badge>}
        />
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <>
              <Button loading={busy === 'validate'} onClick={() => run('validate', async () => { if (dirty) { await saveEditedDraft(id, entries, data.names, data.ctx, snapshot) } else { await persistValidation(id, snapshot) } setInfo(snapshot.conflicts.length ? 'Validação concluída: há violações obrigatórias.' : 'Validação concluída.'); await q.reload() })}><ShieldCheck className="size-4" aria-hidden /> Validar</Button>
              <Button variant="primary" loading={busy === 'save'} disabled={!dirty} onClick={() => void save()}><Save className="size-4" aria-hidden /> Salvar rascunho</Button>
              {s.status === 'rascunho' && <Button loading={busy === 'review'} onClick={() => run('review', async () => { const { error: e } = await supabase.from('schedules').update({ status: 'em_revisao' }).eq('id', id); if (e) throw e; await q.reload() })}>Enviar para revisão</Button>}
              {isAdmin && <Button variant="primary" disabled={dirty || !s.validated_at} onClick={() => setApproveOpen(true)}><Check className="size-4" aria-hidden /> Aprovar</Button>}
              <Button onClick={() => setCancelOpen(true)}>Cancelar escala</Button>
            </>
          )}
          {s.status === 'aprovada' && <Button variant="primary" onClick={() => setRevisionOpen(true)}>Criar nova versão</Button>}
          <Button onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Imprimir</Button>
          <Button onClick={() => { setInfo('Na janela de impressão, escolha “Salvar como PDF” como destino.'); window.print() }}><FileDown className="size-4" aria-hidden /> Exportar PDF</Button>
          <Button onClick={async () => { await navigator.clipboard.writeText(buildWhatsAppSummary(docInput())); setInfo('Resumo copiado para a área de transferência.') }}><Copy className="size-4" aria-hidden /> Copiar resumo</Button>
        </div>
        {dirty && <p role="status" className="mt-2 text-sm text-warn">Há alterações não salvas. Salve o rascunho para validar e poder aprovar.</p>}
        {!dirty && editable && !s.validated_at && <p role="status" className="mt-2 text-sm text-warn">Validação pendente: clique em “Validar” antes de aprovar.</p>}
        {rulesPending && <p className="mt-2 text-sm text-warn">Esta escala usa regras trabalhistas não validadas pelo RH: pode ser salva como rascunho, mas não pode ser aprovada oficialmente.</p>}
        {info && <p role="status" className="mt-2 text-sm text-ok">{info}</p>}
        {error && <div className="mt-2"><ErrorBox message={error} /></div>}
        <div className="mt-2 flex items-center gap-2 text-sm"><Badge tone={gen.tone}>Geração: {gen.label}</Badge>{s.approved_at && <span className="text-muted">Aprovada em {new Date(s.approved_at).toLocaleString('pt-BR')}</span>}</div>
        {s.justification && <p className="mt-1 text-sm text-muted">Justificativa: {s.justification}</p>}
      </div>

      <div className="no-print">
        <ScheduleViewer
          employees={employees}
          entries={entries}
          rangeStart={data.range.rangeStart}
          rangeEnd={data.range.rangeEnd}
          periodStart={s.period_start}
          periodEnd={s.period_end}
          conflicts={validation.conflicts}
          coverage={validation.coverage}
          deficits={validation.deficits}
          onCell={editable ? openCell : undefined}
          selected={selected}
        />
      </div>
      <DiagnosticsPanel conflicts={validation.conflicts} deficits={validation.deficits} warnings={validation.warnings} names={{ shift: shiftName, dept }} label={dm} />
      <PrintSheet model={buildPrintModel(docInput())} />

      <Modal open={!!selected && !!sel} title="Editar dia" onClose={() => setSelected(null)}>
        {selected && sel && (
          <CellEditor
            key={`${selected.employeeId}${selected.date}`}
            entry={sel}
            employeeName={data.names.get(selected.employeeId) ?? ''}
            date={selected.date}
            others={employees.filter((e) => e.id !== selected.employeeId && ['trabalho', 'folga'].includes(entries.find((x) => x.employeeId === e.id && x.date === selected.date)?.kind ?? ''))}
            shifts={data.ctx.shifts.filter((x) => lookups.shifts.find((l) => l.id === x.id)?.active !== false)}
            onApply={apply}
            onSwap={swap}
            onClose={() => setSelected(null)}
          />
        )}
      </Modal>

      <Modal open={approveOpen} title="Aprovar escala" onClose={() => setApproveOpen(false)}>
        <div className="space-y-3 text-sm">
          {validation.conflicts.length > 0 && <ErrorBox message={`Há ${validation.conflicts.length} violação(ões) obrigatória(s). Corrija antes de aprovar.`} />}
          {rulesPending && <ErrorBox message="Há regras trabalhistas não validadas pelo RH. A aprovação oficial está bloqueada até a validação em Configurações." />}
          {missingTotal > 0 && (
            <>
              <p>Há <strong>{missingTotal}</strong> posto(s) sem cobertura (déficit operacional). Para aprovar, registre a justificativa (mín. 10 caracteres).</p>
              <Field label="Justificativa">{(fid) => <Textarea id={fid} value={justification} onChange={(e) => setJustification(e.target.value)} />}</Field>
            </>
          )}
          {missingTotal === 0 && validation.conflicts.length === 0 && !rulesPending && <p>Após aprovada, a escala não poderá ser alterada diretamente; mudanças geram uma nova versão.</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setApproveOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={busy === 'approve'} disabled={validation.conflicts.length > 0 || rulesPending || (missingTotal > 0 && justification.trim().length < 10)} onClick={() => run('approve', async () => { await approveSchedule(id, justification.trim() || null); setApproveOpen(false); setInfo('Escala aprovada.'); await q.reload() })}>Aprovar escala</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={cancelOpen} danger title="Cancelar escala" message="A escala será marcada como cancelada e não poderá mais ser editada." confirmLabel="Cancelar escala" onCancel={() => setCancelOpen(false)} onConfirm={() => run('cancel', async () => { await cancelSchedule(id); setCancelOpen(false); await q.reload() })} />
      <ConfirmDialog open={revisionOpen} title="Criar nova versão" message="Será criado um novo rascunho a partir desta escala aprovada. A versão aprovada continua válida até a nova ser aprovada." confirmLabel="Criar versão" onCancel={() => setRevisionOpen(false)} onConfirm={() => run('revision', async () => { const nid = await createRevision(id); setRevisionOpen(false); navigate(`/escalas/${nid}`) })} />
    </div>
  )
}
