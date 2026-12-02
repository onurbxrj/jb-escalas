import { Calculator, CheckCircle2, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, Card, CardsSkeleton, Field, Input, PageHeader, Select } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { simulate5x2 } from '@/domain/calculations/simulator'
import { formatDuration } from '@/domain/calculations/time'
import { PageHelp } from '@/features/help/PageHelp'
import { useLookups } from '@/hooks/useLookups'
import { listCoverage, listEmployees } from '@/services/db'

const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0))
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span aria-hidden className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-caption font-bold text-white">{n}</span>
        <div>
          <h2 className="text-heading font-semibold">{title}</h2>
          <p className="text-body text-muted-strong">{hint}</p>
        </div>
      </div>
      {children}
    </Card>
  )
}

/** Barra horizontal proporcional (disponível x necessário). */
function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-body">
        <span className="text-muted-strong">{label}</span>
        <strong className="num">{plural(value, 'dia de trabalho', 'dias de trabalho')}</strong>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-surface-2">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} />
      </div>
    </div>
  )
}

export function SimulatorPage() {
  const lookups = useLookups()
  const [storeId, setStoreId] = useState('')
  const [loading, setLoading] = useState(false)
  const [team, setTeam] = useState('8')
  const [hours, setHours] = useState('44')
  const [perDay, setPerDay] = useState<string[]>(Array(7).fill('6'))
  const [fillAll, setFillAll] = useState('6')
  const [source, setSource] = useState<number[] | null>(null)

  async function loadStore(id: string) {
    setStoreId(id)
    setSource(null)
    if (!id) return
    setLoading(true)
    try {
      const [emps, cov] = await Promise.all([listEmployees(id), listCoverage(id)])
      const active = emps.filter((e) => e.status === 'ativo')
      setTeam(String(active.length))
      setSource(active.map((e) => e.weekly_minutes))
      if (active.length) setHours(String(Math.round((active.reduce((s, e) => s + e.weekly_minutes, 0) / active.length / 60) * 10) / 10))
      setPerDay(WEEKDAY_LABELS.map((_, wd) => String(cov.filter((c) => c.weekday === wd).reduce((s, c) => s + c.min_count, 0))))
    } finally {
      setLoading(false)
    }
  }

  const weekly = source ?? Array.from({ length: num(team) }, () => Math.round((Number(hours) || 0) * 60))
  const days = perDay.map(num)
  const r = simulate5x2({ employeeWeeklyMinutes: weekly, minPerDay: days })
  const people = weekly.length
  const short = r.balancePersonDays < 0
  const openDays = days.filter((d) => d > 0).length
  const max = Math.max(r.capacityPersonDays, r.demandPersonDays)

  return (
    <div className="space-y-4">
      <PageHeader icon={Calculator} title="Simulador 5x2" subtitle="Descubra em segundos se a equipe é suficiente para a loja." />
      <PageHelp topic="simulador" />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Step n={1} title="Sua equipe" hint="Quantas pessoas você tem. Escolha uma loja para usar os dados cadastrados.">
            <Field label="Usar dados de uma loja (opcional)">
              {(id) => (
                <Select id={id} value={storeId} onChange={(e) => void loadStore(e.target.value)}>
                  <option value="">Não, vou preencher à mão</option>
                  {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              )}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Quantidade de funcionários" hint={source ? 'Funcionários ativos da loja.' : 'Quem trabalha na escala 5x2.'}>
                {(id) => <Input id={id} type="number" min={0} value={team} disabled={!!source} onChange={(e) => setTeam(e.target.value)} />}
              </Field>
              <Field label="Horas por semana de cada um" hint="Jornada do contrato. Ex.: 44.">
                {(id) => <Input id={id} type="number" min={0} step="0.5" value={hours} disabled={!!source} onChange={(e) => setHours(e.target.value)} />}
              </Field>
            </div>
          </Step>

          <Step n={2} title="Quantas pessoas a loja precisa" hint="Mínimo de pessoas trabalhando em cada dia. Use 0 para loja fechada.">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Mesmo número para todos os dias" className="w-64">
                {(id) => <Input id={id} type="number" min={0} value={fillAll} onChange={(e) => setFillAll(e.target.value)} />}
              </Field>
              <Button onClick={() => setPerDay(Array(7).fill(String(num(fillAll))))}>Aplicar a todos</Button>
            </div>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {WEEKDAY_LABELS.map((d, i) => (
                <label key={d} className={`rounded-control border p-2 text-caption ${days[i] === 0 ? 'border-line bg-surface text-muted' : 'border-line-strong bg-white'}`}>
                  <span className="mb-1 block font-semibold">{d.slice(0, 3)}</span>
                  <Input type="number" min={0} className="text-center" value={perDay[i]} onChange={(e) => setPerDay(perDay.map((v, j) => (j === i ? e.target.value : v)))} aria-label={`Pessoas necessárias na ${d}`} />
                  <span className="mt-1 block text-center">{days[i] === 0 ? 'fechada' : 'pessoas'}</span>
                </label>
              ))}
            </div>
          </Step>
        </div>

        <div className="space-y-4 lg:sticky lg:top-0" aria-live="polite">
          {loading || lookups.loading ? <CardsSkeleton count={2} /> : (
            <>
              <Card className={`space-y-1 border-l-4 ${short ? 'border-l-danger' : 'border-l-success'}`}>
                <p className={`flex items-center gap-2 text-caption font-semibold uppercase tracking-wide ${short ? 'text-danger-fg' : 'text-success-fg'}`}>
                  {short ? <UserPlus className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
                  Resultado
                </p>
                <p className="text-title font-bold" data-testid="sim-verdict">
                  {short ? `Faltam pessoas: contrate ${plural(r.additionalHires, 'funcionário', 'funcionários')}` : r.demandPersonDays === 0 ? 'Informe a necessidade da loja' : 'A equipe é suficiente'}
                </p>
                <p className="text-body text-muted-strong">
                  {short
                    ? `Com ${plural(people, 'pessoa', 'pessoas')} a loja fica descoberta em ${plural(r.deficitPersonDays, 'dia de trabalho', 'dias de trabalho')} por semana. Equipe mínima: ${r.theoreticalMinTeam}.`
                    : r.demandPersonDays === 0
                      ? 'Preencha quantas pessoas a loja precisa em cada dia.'
                      : `Sobram ${plural(r.balancePersonDays, 'dia de trabalho', 'dias de trabalho')} por semana: folga para cobrir férias e faltas.`}
                </p>
              </Card>

              <Card className="space-y-4">
                <h2 className="text-heading font-semibold">Disponível x necessário (por semana)</h2>
                <Bar label="A equipe consegue trabalhar" value={r.capacityPersonDays} max={max} tone="bg-ink" />
                <Bar label="A loja precisa" value={r.demandPersonDays} max={max} tone={short ? 'bg-danger' : 'bg-brand'} />
              </Card>

              <Card>
                <h2 className="mb-3 text-heading font-semibold">Como chegamos nesse número</h2>
                <ol className="space-y-3 text-body">
                  <li className="flex gap-3">
                    <Users className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                    <span><strong>{plural(people, 'funcionário', 'funcionários')}</strong> × 5 dias de trabalho (no 5x2 cada um folga 2) = <strong className="num">{r.capacityPersonDays}</strong> dias de trabalho disponíveis.</span>
                  </li>
                  <li className="flex gap-3">
                    <Calculator className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                    <span>A loja abre <strong>{plural(openDays, 'dia', 'dias')}</strong> e precisa somar <span className="num">{days.filter((d) => d > 0).join(' + ') || '0'}</span> = <strong className="num">{r.demandPersonDays}</strong> dias de trabalho.</span>
                  </li>
                  <li className="flex gap-3">
                    {short ? <UserPlus className="mt-0.5 size-4 shrink-0 text-danger-fg" aria-hidden /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-fg" aria-hidden />}
                    <span>
                      {short
                        ? <>Faltam <strong className="num">{r.deficitPersonDays}</strong>. Cada contratação acrescenta 5 dias de trabalho: são <strong>{plural(r.additionalHires, 'contratação', 'contratações')}</strong> ({r.demandPersonDays} ÷ 5 = {r.theoreticalMinTeam} pessoas no mínimo).</>
                        : <>Sobram <strong className="num">{r.balancePersonDays}</strong>. A equipe mínima para esta necessidade é de <strong>{plural(r.theoreticalMinTeam, 'pessoa', 'pessoas')}</strong>.</>}
                    </span>
                  </li>
                </ol>
                <p className="mt-4 border-t border-line pt-3 text-caption text-muted-strong">Horas contratadas da equipe: <strong className="num">{formatDuration(r.capacityMinutes)}</strong> por semana.</p>
              </Card>

              <Alert tone="warn">
                É uma <strong>estimativa da semana inteira</strong>: não considera turnos, funções, folgas fixas ou férias. A resposta definitiva vem do gerador de escalas.
              </Alert>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
