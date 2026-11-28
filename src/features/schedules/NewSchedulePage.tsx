import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Select, Spinner } from '@/components/ui'
import { simulate5x2 } from '@/domain/calculations/simulator'
import { WEEKDAY_LABELS, diffDays, expandToFullWeeks } from '@/domain/calculations/dates'
import { dmy } from '@/domain/scheduling/documents'
import type { GenerationResult } from '@/domain/scheduling/types'
import { validateSchedule } from '@/domain/validation/validateSchedule'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { runEngine } from '@/services/runEngine'
import { buildGenerationInput, saveGeneratedDraft } from '@/services/schedules'
import type { LoadedInput } from '@/services/schedules'
import { DiagnosticsPanel, GENERATION_LABEL, ScheduleViewer } from './ScheduleParts'

const STEPS = ['Seleção', 'Conferência', 'Cobertura', 'Geração', 'Resultado']

export function NewSchedulePage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const lookups = useLookups()
  const [step, setStep] = useState(0)
  const [storeId, setStoreId] = useState(params.get('loja') ?? '')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [loaded, setLoaded] = useState<LoadedInput | null>(null)
  const [excluded, setExcluded] = useState<string[]>([])
  const [result, setResult] = useState<GenerationResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const periodError = useMemo(() => {
    if (!start || !end) return null
    if (end < start) return 'A data final deve ser igual ou posterior à data inicial.'
    if (diffDays(start, end) > 92) return 'O período máximo é de cerca de 3 meses.'
    return null
  }, [start, end])
  const canStart = !!storeId && !!start && !!end && !periodError

  const dept = (id: string) => lookups.departments.find((d) => d.id === id)?.name ?? '—'
  const shiftName = (id: string) => lookups.shifts.find((s) => s.id === id)?.name ?? id
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

  async function goConfer() {
    setBusy(true)
    setError(null)
    try {
      setLoaded(await buildGenerationInput(storeId, start, end))
      setExcluded([])
      setStep(1)
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const input = useMemo(() => {
    if (!loaded) return null
    const ex = new Set(excluded)
    return { ...loaded.input, employees: loaded.input.employees.filter((e) => !ex.has(e.id)) }
  }, [loaded, excluded])

  const perDay = useMemo(
    () => WEEKDAY_LABELS.map((_, wd) => (input?.coverages ?? []).filter((c) => c.weekday === wd).reduce((s, c) => s + c.minCount, 0)),
    [input],
  )
  const sim = useMemo(
    () => (input ? simulate5x2({ employeeWeeklyMinutes: input.employees.filter((e) => e.active).map((e) => e.weeklyMinutes), minPerDay: perDay }) : null),
    [input, perDay],
  )

  async function generate() {
    if (!input) return
    setBusy(true)
    setError(null)
    try {
      setResult(await runEngine(input))
      setStep(4)
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const gridEmployees = (input?.employees ?? []).filter((e) => e.active).map((e) => ({ id: e.id, name: e.name, department: dept(e.departmentId) }))
  const validation = useMemo(
    () => (result && input ? validateSchedule({ ...input, employees: input.employees.filter((e) => e.active) }, result.entries, { rangeStart: result.rangeStart, rangeEnd: result.rangeEnd }) : null),
    [result, input],
  )

  const alerts: string[] = []
  if (input) {
    if (input.shifts.length === 0) alerts.push('A loja não possui turnos ativos. Cadastre turnos antes de gerar.')
    if (input.coverages.length === 0) alerts.push('Nenhuma cobertura mínima foi configurada para esta loja.')
    if (!input.rules.some((r) => r.rhValidated)) alerts.push('As regras trabalhistas ainda não foram validadas pelo RH: a escala poderá ser gerada e salva como rascunho, mas não poderá ser aprovada oficialmente.')
    if (input.employees.filter((e) => e.active).length === 0) alerts.push('Nenhum funcionário ativo participará da escala.')
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Nova escala" subtitle="Fluxo guiado em 5 etapas." />
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={`rounded-full px-3 py-1 ${i === step ? 'bg-ink text-white' : i < step ? 'bg-brand/60' : 'bg-slate-200 text-slate-600'}`}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      {error && <ErrorBox message={error} />}

      {step === 0 && (
        <Card>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Loja">
              {(id) => (
                <Select id={id} value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {lookups.stores.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Data inicial">{(id) => <Input id={id} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Data final" error={periodError ?? undefined}>{(id) => <Input id={id} type="date" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
            <Field label="Regime de escala">{(id) => <Select id={id} disabled><option>5x2</option></Select>}</Field>
          </div>
          {start && end && !periodError && (() => {
            const r = expandToFullWeeks(start, end)
            return r.start !== start || r.end !== end ? <p className="mt-2 text-xs text-muted">A escala será gerada em semanas completas ({dmy(r.start)} a {dmy(r.end)}) para validar a transição entre semanas e meses.</p> : null
          })()}
          <div className="mt-4 flex justify-end">
            <Button variant="primary" disabled={!canStart || lookups.loading} loading={busy} onClick={() => void goConfer()}>Continuar</Button>
          </div>
        </Card>
      )}

      {step === 1 && input && loaded && (
        <div className="space-y-3">
          <Card>
            <h2 className="mb-2 font-semibold">Funcionários participantes</h2>
            {loaded.input.employees.length === 0 ? <EmptyState title="Nenhum funcionário cadastrado nesta loja." /> : (
              <ul className="grid gap-1 text-sm sm:grid-cols-2">
                {loaded.input.employees.map((e) => (
                  <li key={e.id}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" disabled={!e.active} checked={e.active && !excluded.includes(e.id)} onChange={(ev) => setExcluded(ev.target.checked ? excluded.filter((x) => x !== e.id) : [...excluded, e.id])} />
                      {e.name} <span className="text-muted">({dept(e.departmentId)})</span>
                      {!e.active && <Badge>Inativo — não participa</Badge>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="grid gap-3 lg:grid-cols-3">
            <Card>
              <h2 className="mb-2 font-semibold">Turnos disponíveis</h2>
              <ul className="space-y-1 text-sm">{input.shifts.map((s) => <li key={s.id}>{s.name} — {Math.floor(s.netMinutes / 60)}h{String(s.netMinutes % 60).padStart(2, '0')} líquidas</li>)}</ul>
              {input.shifts.length === 0 && <p className="text-sm text-muted">Nenhum turno ativo.</p>}
            </Card>
            <Card>
              <h2 className="mb-2 font-semibold">Ausências no período</h2>
              {input.absences.length === 0 ? <p className="text-sm text-muted">Nenhuma ausência registrada.</p> : (
                <ul className="space-y-1 text-sm">
                  {input.absences.map((a, i) => <li key={i}>{input.employees.find((e) => e.id === a.employeeId)?.name}: {a.kind} de {dm(a.startDate)} a {dm(a.endDate)}</li>)}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="mb-2 font-semibold">Regras aplicáveis</h2>
              <ul className="space-y-1 text-sm">
                {input.rules.map((r) => (
                  <li key={r.id}>{r.name} <Badge tone={r.rhValidated ? 'ok' : 'warn'}>{r.rhValidated ? 'Validada pelo RH' : 'Não validada'}</Badge></li>
                ))}
              </ul>
              {input.rules.length === 0 && <p className="text-sm text-danger">Nenhuma regra vigente no período.</p>}
            </Card>
          </div>
          <div className="flex justify-between">
            <Button onClick={() => setStep(0)}>Voltar</Button>
            <Button variant="primary" onClick={() => setStep(2)}>Continuar</Button>
          </div>
        </div>
      )}

      {step === 2 && input && sim && (
        <div className="space-y-3">
          <Card>
            <h2 className="mb-2 font-semibold">Necessidades mínimas por dia</h2>
            <div className="grid grid-cols-7 gap-2 text-center text-sm">
              {WEEKDAY_LABELS.map((d, i) => <div key={d} className="rounded border border-slate-200 p-2"><div className="text-xs text-muted">{d.slice(0, 3)}</div><div className="text-lg font-bold">{perDay[i]}</div></div>)}
            </div>
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Resultado preliminar (simulação agregada)</h2>
            <p className="text-sm">Capacidade <strong>{sim.capacityPersonDays}</strong> pessoa-dias · Necessidade <strong>{sim.demandPersonDays}</strong> · {sim.balancePersonDays < 0 ? <span className="text-danger">Déficit {sim.deficitPersonDays}</span> : <span className="text-ok">Sobra {sim.balancePersonDays}</span>} · Equipe mínima teórica <strong>{sim.theoreticalMinTeam}</strong>{sim.additionalHires > 0 && <> · <span className="text-danger">faltam ~{sim.additionalHires} funcionário(s)</span></>}</p>
            <p className="mt-1 text-xs text-muted">Estimativa agregada: a viabilidade real por turno e função é avaliada ao gerar.</p>
          </Card>
          {alerts.length > 0 && <Card className="border-amber-300 bg-amber-50"><h2 className="mb-1 font-semibold">Alertas de configuração</h2><ul className="list-disc space-y-1 pl-5 text-sm">{alerts.map((a) => <li key={a}>{a}</li>)}</ul></Card>}
          <div className="flex justify-between">
            <Button onClick={() => setStep(1)}>Voltar</Button>
            <Button variant="primary" onClick={() => setStep(3)}>Continuar</Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <Card className="space-y-3 text-center">
          <p className="text-sm text-muted">O algoritmo é determinístico: as mesmas informações geram sempre a mesma escala. Nenhuma regra obrigatória é flexibilizada.</p>
          <Button variant="primary" className="px-8 py-3 text-base" loading={busy} onClick={() => void generate()}>GERAR ESCALA</Button>
          <div><Button onClick={() => setStep(2)}>Voltar</Button></div>
        </Card>
      )}

      {step === 4 && result && input && validation && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={GENERATION_LABEL[result.status].tone}>{GENERATION_LABEL[result.status].label}</Badge>
            <span className="text-sm text-muted">{result.iterations} reotimizações na busca local</span>
          </div>
          {result.status === 'config_invalida' ? (
            <DiagnosticsPanel conflicts={[]} deficits={[]} warnings={result.warnings} diagnostics={result.diagnostics} names={{ shift: shiftName, dept }} label={dm} />
          ) : (
            <>
              <ScheduleViewer
                employees={gridEmployees}
                entries={result.entries}
                rangeStart={result.rangeStart}
                rangeEnd={result.rangeEnd}
                periodStart={start}
                periodEnd={end}
                conflicts={result.conflicts}
                coverage={validation.coverage}
                deficits={result.deficits}
              />
              <DiagnosticsPanel conflicts={result.conflicts} deficits={result.deficits} warnings={result.warnings} diagnostics={result.diagnostics} names={{ shift: shiftName, dept }} label={dm} />
            </>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button onClick={() => setStep(3)}>Gerar novamente</Button>
            <div className="flex gap-2">
              {result.status === 'config_invalida' && <Button onClick={() => setStep(2)}>Revisar configuração</Button>}
              {result.status !== 'config_invalida' && (
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true)
                    setError(null)
                    try {
                      const id = await saveGeneratedDraft(storeId, input, result, loaded?.employeeRows ?? [])
                      navigate(`/escalas/${id}`)
                    } catch (e) {
                      setError(friendlyError(e))
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  Salvar como rascunho{result.status !== 'viavel' ? ' (incompleta)' : ''}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {lookups.loading && <Spinner />}
    </div>
  )
}
