import { CalendarPlus, Check, Download, Save } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/app/auth'
import {
  ActionBar,
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '@/components/ui'
import { WEEKDAY_LABELS, addDays, diffDays, expandToFullWeeks, startOfWeek, dm, dmy } from '@/domain/calculations/dates'
import { simulate5x2 } from '@/domain/calculations/simulator'
import { applyChange, changedKeys, swapEntries } from '@/domain/scheduling/insights'
import { blankSchedule } from '@/domain/scheduling/manual'
import type { Entry, GenerationResult, Peak, ScheduleContext } from '@/domain/scheduling/types'
import { peakMissing, peakProblem } from '@/domain/validation/peaks'
import { validateSchedule } from '@/domain/validation/validateSchedule'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { todayInSaoPaulo } from '@/lib/today'
import { addUnavailability, listHolidays, replacePeaks } from '@/services/db'
import { runEngine } from '@/services/runEngine'
import { approveSchedule, buildGenerationInput, saveGeneratedDraft } from '@/services/schedules'
import type { LoadedInput } from '@/services/schedules'
import { floaterLine, orderHint } from './floaterText'
import { PeakEditor } from './PeakEditor'
import { DiagnosticsPanel, GENERATION_LABEL, generationBadge } from './ScheduleParts'
import { ScheduleWorkspace } from './ScheduleWorkspace'
import { useEntryHistory } from './useEntryHistory'

const STEPS = ['Configurar', 'Gerar e conferir', 'Finalizar']
const GENERATOR_WARNINGS = ['TURNO_DESCARTADO', 'JORNADA_INCOMPATIVEL']
const LAST_STORE = 'jb-escalas:ultima-loja'

/** Segunda a domingo da próxima semana (sugestão para quem gera a escala recorrente). */
function nextWeek(today: string) {
  const start = addDays(startOfWeek(today), 7)
  return { start, end: addDays(start, 6) }
}
function nextMonth(today: string) {
  const y = Number(today.slice(0, 4))
  const m = Number(today.slice(5, 7))
  const ny = m === 12 ? y + 1 : y
  const nm = m === 12 ? 1 : m + 1
  const first = `${ny}-${String(nm).padStart(2, '0')}-01`
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return { start: first, end: `${ny}-${String(nm).padStart(2, '0')}-${String(last).padStart(2, '0')}` }
}

export function NewSchedulePage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { isAdmin } = useAuth()
  const [params] = useSearchParams()
  const lookups = useLookups()
  const holidaysQ = useAsync(listHolidays, [])
  const today = todayInSaoPaulo()
  const suggested = useMemo(() => nextWeek(today), [today])

  const [step, setStep] = useState(0)
  const [pickedStore, setStoreId] = useState(params.get('loja') ?? localStorage.getItem(LAST_STORE) ?? '')
  const [start, setStart] = useState<string>(suggested.start)
  const [end, setEnd] = useState<string>(suggested.end)
  const [loaded, setLoaded] = useState<LoadedInput | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [excluded, setExcluded] = useState<string[]>([])
  const [result, setResult] = useState<GenerationResult | null>(null)
  const { entries, change, undo, reset, canUndo } = useEntryHistory()
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [justification, setJustification] = useState('')
  const reqRef = useRef(0)
  const [peaks, setPeaks] = useState<Peak[]>([])
  const [peaksDirty, setPeaksDirty] = useState(false)
  const [savingPeaks, setSavingPeaks] = useState(false)
  const [pending, setPending] = useState<(() => void) | null>(null)

  const stores = lookups.stores.filter((s) => s.active)
  // loja padrão: a escolhida (ou a última usada); sem escolha, a única disponível
  const storeId = pickedStore || (stores.length === 1 ? (stores[0]?.id ?? '') : '')

  const periodError = useMemo(() => {
    if (!start || !end) return 'Informe o período.'
    if (end < start) return 'A data final deve ser igual ou posterior à data inicial.'
    if (diffDays(start, end) > 92) return 'O período máximo é de cerca de 3 meses.'
    return null
  }, [start, end])

  // carrega equipe, turnos, cobertura, regras e histórico automaticamente
  useEffect(() => {
    if (!storeId || periodError) return void setLoaded(null)
    const id = ++reqRef.current
    setLoading(true)
    setLoadError(null)
    const t = window.setTimeout(() => {
      buildGenerationInput(storeId, start, end)
        .then((l) => { if (id === reqRef.current) { setLoaded(l); setExcluded([]); setPeaks(l.input.peaks ?? []); setPeaksDirty(false) } })
        .catch((e) => { if (id === reqRef.current) setLoadError(friendlyError(e)) })
        .finally(() => { if (id === reqRef.current) setLoading(false) })
    }, 250)
    return () => window.clearTimeout(t)
  }, [storeId, start, end, periodError])

  const dept = (id: string) => lookups.departments.find((d) => d.id === id)?.name ?? '—'
  const roleName = (id: string) => lookups.roles.find((r) => r.id === id)?.name ?? '—'

  const input = useMemo(() => {
    if (!loaded) return null
    const ex = new Set(excluded)
    return { ...loaded.input, peaks, employees: loaded.input.employees.filter((e) => !ex.has(e.id)) }
  }, [loaded, excluded, peaks])
  const active = useMemo(() => (input ? input.employees.filter((e) => e.active) : []), [input])
  const perDay = useMemo(() => WEEKDAY_LABELS.map((_, wd) => (input?.coverages ?? []).filter((c) => c.weekday === wd).reduce((s, c) => s + c.minCount, 0)), [input])
  const sim = useMemo(() => (input ? simulate5x2({ employeeWeeklyMinutes: active.map((e) => e.weeklyMinutes), minPerDay: perDay }) : null), [input, active, perDay])

  const alerts: { tone: 'warn' | 'danger'; text: string }[] = []
  if (input) {
    if (input.shifts.length === 0) alerts.push({ tone: 'danger', text: 'A loja não possui turnos ativos. Cadastre turnos antes de gerar.' })
    if (input.coverages.length === 0) alerts.push({ tone: 'warn', text: 'Nenhuma cobertura mínima foi configurada: a escala será gerada sem metas de cobertura.' })
    if (active.length === 0) alerts.push({ tone: 'danger', text: 'Nenhum funcionário ativo participará da escala.' })
    if (input.rules.length === 0) alerts.push({ tone: 'danger', text: 'Não há regra trabalhista vigente no período. Cadastre em Configurações.' })
    else if (!input.rules.some((r) => r.rhValidated)) alerts.push({ tone: 'warn', text: 'As regras trabalhistas ainda não foram validadas pelo RH: a escala poderá ser gerada e salva como rascunho, mas não aprovada oficialmente.' })
    if (sim && sim.additionalHires > 0) alerts.push({ tone: 'warn', text: `Estimativa: faltam cerca de ${sim.additionalHires} funcionário(s) para atender a cobertura mínima.` })
  }
  if (input && peaks.some((x) => peakProblem(x, input)?.level === 'error')) alerts.push({ tone: 'danger', text: 'Corrija os horários de pico antes de gerar.' })
  const badge = result ? generationBadge(result.status, (input?.coverages ?? []).some((c) => c.minCount > 0) || peaks.length > 0) : null
  const blocking = alerts.some((a) => a.tone === 'danger')

  const ctx: ScheduleContext | null = useMemo(() => (input ? { employees: active, shifts: input.shifts, rules: input.rules, absences: input.absences, coverages: input.coverages, storeHours: input.storeHours, peaks: input.peaks, history: input.history } : null), [input, active])
  const range = result ? { rangeStart: result.rangeStart, rangeEnd: result.rangeEnd } : null
  const validation = useMemo(() => (ctx && range ? validateSchedule(ctx, entries, range) : null), [ctx, range?.rangeStart, range?.rangeEnd, entries]) // eslint-disable-line react-hooks/exhaustive-deps
  // avisos do gerador (turno descartado, carga incompatível) não dependem das edições; os da validação são recalculados
  const shownWarnings = useMemo(() => [...(result?.warnings ?? []).filter((w) => GENERATOR_WARNINGS.includes(w.code)), ...(validation?.warnings ?? [])], [result, validation])
  const dirtyKeys = useMemo(() => changedKeys(result?.entries ?? [], entries), [result, entries])

  const gridEmployees = useMemo(
    () => (loaded ? active.map((e) => { const row = loaded.employeeRows.find((r) => r.id === e.id); return { id: e.id, name: e.name, role: roleName(row?.job_role_id ?? e.jobRoleId), department: dept(e.departmentId) } }) : []),
    [loaded, active, lookups.roles, lookups.departments], // eslint-disable-line react-hooks/exhaustive-deps
  )

  async function generate() {
    if (!input) return
    setGenerating(true)
    setError(null)
    setStep(1)
    try {
      const r = await runEngine(input)
      setResult(r)
      reset(r.entries)
      localStorage.setItem(LAST_STORE, storeId)
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setGenerating(false)
    }
  }

  /** Escala em branco para montar à mão (sem o gerador). */
  function startManual() {
    if (!input) return
    const r = blankSchedule(input)
    setError(null)
    setResult(r)
    reset(r.entries)
    localStorage.setItem(LAST_STORE, storeId)
    setStep(1)
  }

  async function savePeaks() {
    setSavingPeaks(true)
    try {
      await replacePeaks(storeId, peaks)
      setPeaksDirty(false)
      toast.success('Horários de pico salvos', 'Valem para as próximas escalas desta loja.')
    } catch (e) {
      toast.error('Não foi possível salvar', friendlyError(e))
    } finally {
      setSavingPeaks(false)
    }
  }

  /** Pede confirmação antes de perder o que foi editado. */
  const guard = (action: () => void) => {
    if (dirtyKeys.size > 0) setPending(() => action)
    else action()
  }

  async function applyEdit(e: Entry, register: boolean) {
    change(applyChange(entries, e))
    if (e.kind !== 'indisponivel' || !register) return
    try {
      await addUnavailability({ employee_id: e.employeeId, kind: 'indisponivel', start_date: e.date, end_date: e.date, note: e.note ?? null })
      toast.success('Indisponibilidade registrada', 'Será respeitada nas próximas escalas.')
    } catch (x) {
      toast.error('Não foi possível registrar no cadastro', friendlyError(x))
    }
  }

  const missingTotal = validation ? validation.deficits.reduce((s, d) => s + d.missing, 0) + peakMissing(validation.peaks) : 0
  const rulesPending = !!input && input.rules.some((r) => !r.rhValidated)
  const canApprove = isAdmin && !!validation && validation.conflicts.length === 0 && !rulesPending && (missingTotal === 0 || justification.trim().length >= 10)

  async function save(then: 'abrir' | 'exportar' | 'aprovar') {
    if (!input || !result || !validation) return
    setSaving(then)
    setError(null)
    try {
      const final: GenerationResult = { ...result, entries, conflicts: validation.conflicts, deficits: validation.deficits, peaks: validation.peaks, warnings: shownWarnings }
      const id = await saveGeneratedDraft(storeId, input, final, loaded?.employeeRows ?? [])
      if (then === 'aprovar') {
        await approveSchedule(id, justification.trim() || null)
        toast.success('Escala aprovada')
      } else toast.success('Rascunho salvo')
      navigate(`/escalas/${id}${then === 'exportar' ? '?exportar=1' : ''}`)
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setSaving(null)
    }
  }

  const presets = [
    { label: 'Próxima semana', ...nextWeek(today) },
    { label: 'Próximas 4 semanas', start: nextWeek(today).start, end: addDays(nextWeek(today).start, 27) },
    { label: 'Próximo mês', ...nextMonth(today) },
  ]
  const full = start && end && !periodError ? expandToFullWeeks(start, end) : null

  return (
    <div className="space-y-4">
      <PageHeader icon={CalendarPlus} title="Nova escala" subtitle={step === 0 || !result ? 'Em três passos: configure, confira e finalize.' : `${stores.find((s) => s.id === storeId)?.name ?? ''} · ${dmy(start)} a ${dmy(end)} · ${active.length} ${active.length === 1 ? 'pessoa' : 'pessoas'}`} />
      {step === 0 && <PageHelp topic="escalas" />}
      <ol className="flex flex-wrap gap-2 text-body" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={`flex items-center gap-2 rounded-full px-3 py-1 ${i === step ? 'bg-ink font-semibold text-white' : i < step ? 'bg-brand-soft text-ink' : 'bg-surface-2 text-muted-strong'}`}>
            <span className="num flex size-5 items-center justify-center rounded-full bg-white/20 text-caption">{i < step ? <Check className="size-3" aria-hidden /> : i + 1}</span> <span className={i === step ? '' : 'max-sm:sr-only'}>{s}</span>
          </li>
        ))}
      </ol>
      {error && <ErrorBox message={error} />}

      {/* ETAPA 1 — CONFIGURAR */}
      {step === 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
          <Card className="space-y-4">
            <h2 className="text-heading font-semibold">Loja e período</h2>
            <Field label="Loja" required>
              {(id) => (
                <Select id={id} value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              )}
            </Field>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Períodos sugeridos">
              {presets.map((p) => (
                <Button key={p.label} size="sm" variant={start === p.start && end === p.end ? 'primary' : 'secondary'} onClick={() => { setStart(p.start); setEnd(p.end) }}>{p.label}</Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data inicial" required>{(id) => <Input id={id} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
              <Field label="Data final" required error={periodError ?? undefined}>{(id) => <Input id={id} type="date" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
            </div>
            {full && (full.start !== start || full.end !== end) && <p className="text-caption text-muted-strong">A escala é gerada em semanas completas ({dmy(full.start)} a {dmy(full.end)}) para validar a transição entre semanas e meses.</p>}
            <Field label="Regime de escala">{(id) => <Select id={id} disabled><option>5x2 (5 dias de trabalho, 2 de folga)</option></Select>}</Field>
            <Button variant="primary" className="w-full" disabled={!input || blocking || active.length === 0 || loading} loading={generating} onClick={() => guard(() => void generate())}>
              GERAR ESCALA
            </Button>
            <Button className="w-full" disabled={!input || blocking || active.length === 0 || loading || generating} onClick={() => guard(startManual)}>
              Montar manualmente
            </Button>
            <p className="text-caption text-muted-strong">{!storeId ? 'Escolha a loja para continuar.' : periodError ? 'Corrija o período para continuar.' : blocking ? 'Corrija os avisos em vermelho para continuar.' : 'Montar manualmente abre a escala em branco, com folga em todos os dias.'}</p>
          </Card>

          <div className="space-y-3">
            {!storeId && <EmptyState title="Escolha uma loja">Os funcionários, turnos, cobertura e regras serão carregados automaticamente.</EmptyState>}
            {storeId && loading && <div role="status" aria-label="Carregando configuração" className="space-y-2"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>}
            {loadError && <ErrorBox message={loadError} />}
            {input && !loading && (
              <>
                {alerts.map((a) => <Alert key={a.text} tone={a.tone}>{a.text}</Alert>)}
                <Card className="space-y-3">
                  <h2 className="text-heading font-semibold">Configuração carregada</h2>
                  <dl className="grid gap-3 sm:grid-cols-3">
                    <div><dt className="text-caption text-muted-strong">Funcionários participantes</dt><dd className="num text-title font-bold">{active.length}</dd></div>
                    <div><dt className="text-caption text-muted-strong">Turnos ativos</dt><dd className="num text-title font-bold">{input.shifts.length}</dd></div>
                    <div><dt className="text-caption text-muted-strong">Ausências no período</dt><dd className="num text-title font-bold">{input.absences.length}</dd></div>
                  </dl>
                  <div className="flex flex-wrap items-center gap-2 text-body">
                    <span className="text-muted-strong">Regras:</span>
                    {input.rules.map((r) => <span key={r.id} className={`min-w-0 break-words font-medium ${r.rhValidated ? 'text-success-fg' : 'text-warn-fg'}`}>{r.name} ({r.rhValidated ? 'validada pelo RH' : 'não validada'})</span>)}
                  </div>
                  {sim && (
                    <p className="text-body text-muted-strong">
                      A equipe tem <strong className="num text-fg">{sim.capacityPersonDays}</strong> dias de trabalho por semana e a loja precisa de <strong className="num text-fg">{sim.demandPersonDays}</strong>
                      {sim.balancePersonDays < 0 ? <> · <span className="font-semibold text-danger-fg">faltam {sim.deficitPersonDays}</span></> : <> · <span className="font-semibold text-success-fg">sobram {sim.balancePersonDays}</span></>}. É uma estimativa; o resultado real aparece ao gerar.
                    </p>
                  )}
                </Card>
                {loaded && loaded.floaters.length > 0 && (
                  <Card className="space-y-2">
                    <h2 className="text-heading font-semibold">Folguistas</h2>
                    <ul className="space-y-0.5 text-body">{loaded.floaters.map((f) => <li key={f.id}>{floaterLine(f)}</li>)}</ul>
                    {orderHint(loaded.floaters) && <Alert tone="warn">{orderHint(loaded.floaters)}</Alert>}
                  </Card>
                )}
                <PeakEditor
                  peaks={peaks}
                  onChange={(next) => { setPeaks(next); setPeaksDirty(true) }}
                  dirty={peaksDirty}
                  saving={savingPeaks}
                  onSave={() => void savePeaks()}
                  departments={lookups.departments.filter((d) => active.some((e) => e.departmentId === d.id) || peaks.some((x) => x.departmentId === d.id))}
                  employees={active}
                  absences={input.absences}
                  shifts={input.shifts}
                  storeHours={input.storeHours}
                  defaultDate={start}
                />
                <details className="rounded-card border border-line bg-white p-4">
                  <summary className="cursor-pointer text-body font-semibold">Ajustar participantes, turnos e ausências</summary>
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-body font-medium">Funcionários</p>
                      <ul className="max-h-56 space-y-1 overflow-auto">
                        {loaded?.input.employees.map((e) => (
                          <li key={e.id}>
                            <Checkbox disabled={!e.active} checked={e.active && !excluded.includes(e.id)} onChange={(ev) => setExcluded(ev.target.checked ? excluded.filter((x) => x !== e.id) : [...excluded, e.id])} label={<>{e.name} <span className="text-muted-strong">({dept(e.departmentId)})</span> {!e.active && <Badge>Inativo</Badge>}</>} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <p className="mb-1 text-body font-medium">Turnos disponíveis</p>
                        <ul className="space-y-0.5 text-body">{input.shifts.map((s) => <li key={s.id}>{s.name} — {Math.floor(s.netMinutes / 60)}h{String(s.netMinutes % 60).padStart(2, '0')} líquidas</li>)}</ul>
                      </div>
                      <div>
                        <p className="mb-1 text-body font-medium">Ausências</p>
                        {input.absences.length === 0 ? <p className="text-body text-muted-strong">Nenhuma no período.</p> : <ul className="space-y-0.5 text-body">{input.absences.map((a, i) => <li key={i}>{input.employees.find((e) => e.id === a.employeeId)?.name}: {a.kind === 'outra_loja' ? `em ${a.note ?? 'outra loja'}` : a.kind} de {dm(a.startDate)} a {dm(a.endDate)}</li>)}</ul>}
                      </div>
                    </div>
                  </div>
                </details>
              </>
            )}
          </div>
        </div>
      )}

      {/* ETAPA 2 — GERAR E CONFERIR */}
      {step === 1 && (
        <div className="space-y-4">
          {generating && <div role="status" aria-label="Gerando escala" className="space-y-2"><Skeleton className="h-12" /><Skeleton className="h-72" /></div>}
          {!generating && result && result.status === 'config_invalida' && (
            <>
              <Badge tone="danger">{GENERATION_LABEL.config_invalida.label}</Badge>
              <DiagnosticsPanel conflicts={[]} deficits={[]} warnings={result.warnings} diagnostics={result.diagnostics} names={{ shift: (x) => x, dept }} label={dm} />
              <Button onClick={() => setStep(0)}>Voltar e ajustar a configuração</Button>
            </>
          )}
          {!generating && result && result.status !== 'config_invalida' && validation && ctx && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
                <span className="text-body text-muted-strong">Clique em uma célula para ajustar; o impacto é recalculado na hora.</span>
              </div>
              {(validation.conflicts.length > 0 || missingTotal > 0) && (
                <Alert tone={validation.conflicts.length > 0 ? 'danger' : 'warn'} title={[validation.conflicts.length > 0 && `${validation.conflicts.length} ${validation.conflicts.length === 1 ? 'conflito de regra' : 'conflitos de regra'}`, missingTotal > 0 && `${missingTotal} ${missingTotal === 1 ? 'vaga em aberto' : 'vagas em aberto'}`].filter(Boolean).join(' e ')}>
                  {validation.conflicts.length > 0 ? 'Conflitos impedem a aprovação; você ainda pode salvar como rascunho.' : 'Para aprovar, será preciso justificar.'} <a href="#diagnostico" className="font-semibold underline">Ver o que corrigir</a>
                </Alert>
              )}
              <ScheduleWorkspace
                employees={gridEmployees}
                entries={entries}
                ctx={ctx}
                validation={validation}
                rangeStart={result.rangeStart}
                rangeEnd={result.rangeEnd}
                periodStart={start}
                periodEnd={end}
                today={today}
                holidays={new Map((holidaysQ.data ?? []).filter((h) => h.store_id === null || h.store_id === storeId).map((h) => [h.holiday_date, h.name]))}
                deptName={dept}
                roleName={roleName}
                storeName={stores.find((s) => s.id === storeId)?.name}
                dirtyKeys={dirtyKeys}
                actions={
                  <Button disabled={!canUndo} onClick={undo}>Desfazer</Button>
                }
                edit={{
                  onApply: (e, o) => void applyEdit(e, o.registerUnavailability),
                  onChange: change,
                  onSwap: (employeeId, date, otherId) => change(swapEntries(entries, employeeId, date, otherId)),
                }}
              />
              <DiagnosticsPanel conflicts={validation.conflicts} deficits={validation.deficits} peaks={validation.peaks} warnings={shownWarnings} diagnostics={result.diagnostics} names={{ shift: (x) => ctx.shifts.find((s) => s.id === x)?.name ?? x, dept }} label={dm} />
              <ActionBar>
                <div className="flex gap-2">
                  <Button onClick={() => guard(() => { setResult(null); reset([]); setStep(0) })}>Voltar</Button>
                  {result.status !== 'manual' && <Button loading={generating} onClick={() => guard(() => void generate())}>Gerar novamente</Button>}
                </div>
                <Button variant="primary" onClick={() => setStep(2)}>Continuar</Button>
              </ActionBar>
            </>
          )}
        </div>
      )}

      {/* ETAPA 3 — FINALIZAR */}
      {step === 2 && result && validation && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="text-heading font-semibold">Resumo</h2>
            <dl className="space-y-2 text-body">
              <div className="flex justify-between"><dt className="text-muted-strong">Loja</dt><dd className="font-medium">{stores.find((s) => s.id === storeId)?.name}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-strong">Período</dt><dd className="font-medium">{dmy(start)} a {dmy(end)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-strong">Funcionários</dt><dd className="num font-medium">{active.length}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-strong">Violações obrigatórias</dt><dd className={`num font-semibold ${validation.conflicts.length ? 'text-danger-fg' : 'text-success-fg'}`}>{validation.conflicts.length}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-strong">Postos sem cobertura</dt><dd className={`num font-semibold ${missingTotal ? 'text-warn-fg' : 'text-success-fg'}`}>{missingTotal}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-strong">Alterações manuais</dt><dd className="num font-medium">{dirtyKeys.size}</dd></div>
            </dl>
            {validation.conflicts.length > 0 && <Alert tone="danger">Há violações de regra obrigatória: a escala pode ser salva como rascunho, mas não pode ser aprovada.</Alert>}
            {rulesPending && <Alert tone="warn">Regras trabalhistas ainda não validadas pelo RH: aprovação oficial bloqueada.</Alert>}
            {missingTotal > 0 && isAdmin && (
              <Field label="Justificativa do déficit (necessária para aprovar)" hint="Mínimo de 10 caracteres.">{(id) => <Textarea id={id} value={justification} onChange={(e) => setJustification(e.target.value)} />}</Field>
            )}
          </Card>
          <Card className="space-y-3">
            <h2 className="text-heading font-semibold">O que fazer agora?</h2>
            <Button variant="primary" className="w-full" loading={saving === 'abrir'} disabled={!!saving} onClick={() => void save('abrir')}><Save className="size-4" aria-hidden /> Salvar como rascunho</Button>
            <Button className="w-full" loading={saving === 'exportar'} disabled={!!saving} onClick={() => void save('exportar')}><Download className="size-4" aria-hidden /> Salvar e exportar</Button>
            {isAdmin && <Button className="w-full" loading={saving === 'aprovar'} disabled={!!saving || !canApprove} onClick={() => void save('aprovar')}><Check className="size-4" aria-hidden /> Salvar e aprovar</Button>}
            {isAdmin && !canApprove && <p className="text-caption text-muted-strong">Para aprovar: sem violações, regras validadas pelo RH{missingTotal > 0 ? ' e justificativa do déficit' : ''}.</p>}
            {!isAdmin && <p className="text-caption text-muted-strong">A aprovação é feita por um administrador. Salve como rascunho e envie para revisão.</p>}
            <Button onClick={() => setStep(1)}>Voltar para a conferência</Button>
          </Card>
        </div>
      )}
      <ConfirmDialog
        open={pending !== null}
        title="Descartar a escala atual?"
        message="Você tem alterações que ainda não foram salvas. Elas serão perdidas."
        confirmLabel="Descartar e continuar"
        danger
        onCancel={() => setPending(null)}
        onConfirm={() => { pending?.(); setPending(null) }}
      />
    </div>
  )
}
