import { useState } from 'react'
import { Card, Field, Input, PageHeader, Select, CardsSkeleton } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { formatDuration } from '@/domain/calculations/time'
import { simulate5x2 } from '@/domain/calculations/simulator'
import { useLookups } from '@/hooks/useLookups'
import { listCoverage, listEmployees } from '@/services/db'

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-md border border-line bg-white p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`text-xl font-bold ${tone ?? ""}`}>{value}</p>
    </div>
  )
}

const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0))

export function SimulatorPage() {
  const lookups = useLookups()
  const [storeId, setStoreId] = useState('')
  const [loading, setLoading] = useState(false)
  const [team, setTeam] = useState('8')
  const [hours, setHours] = useState('44')
  const [perDay, setPerDay] = useState<string[]>(Array(7).fill('6'))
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
  const r = simulate5x2({ employeeWeeklyMinutes: weekly, minPerDay: perDay.map(num) })

  return (
    <div className="space-y-4">
      <PageHeader title="Simulador 5x2" subtitle="Estimativa rápida da capacidade da equipe. Use manualmente ou carregue os dados de uma loja." />
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Loja (opcional)">
            {(id) => (
              <Select id={id} value={storeId} onChange={(e) => void loadStore(e.target.value)}>
                <option value="">Simulação manual</option>
                {lookups.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Quantidade de funcionários" hint={source ? 'Carregado da loja (ativos).' : undefined}>
            {(id) => <Input id={id} type="number" min={0} value={team} disabled={!!source} onChange={(e) => setTeam(e.target.value)} />}
          </Field>
          <Field label="Jornada semanal individual (horas)">
            {(id) => <Input id={id} type="number" min={0} step="0.5" value={hours} disabled={!!source} onChange={(e) => setHours(e.target.value)} />}
          </Field>
        </div>
        <fieldset className="mt-4">
          <legend className="mb-1 text-sm font-medium">Mínimo de funcionários por dia (0 = loja fechada)</legend>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {WEEKDAY_LABELS.map((d, i) => (
              <label key={d} className="text-xs">
                {d.slice(0, 3)}
                <Input type="number" min={0} value={perDay[i]} onChange={(e) => setPerDay(perDay.map((v, j) => (j === i ? e.target.value : v)))} aria-label={`Mínimo ${d}`} />
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      {loading || lookups.loading ? <CardsSkeleton count={6} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-live="polite">
          <Stat label="Capacidade disponível" value={`${r.capacityPersonDays} pessoa-dias`} />
          <Stat label="Necessidade operacional" value={`${r.demandPersonDays} pessoa-dias`} />
          <Stat label={r.balancePersonDays < 0 ? 'Déficit' : 'Sobra'} value={`${Math.abs(r.balancePersonDays)} pessoa-dias`} tone={r.balancePersonDays < 0 ? 'text-danger-fg' : 'text-success-fg'} />
          <Stat label="Equipe mínima teórica" value={`${r.theoreticalMinTeam} funcionários`} />
          <Stat label="Contratação adicional estimada" value={`${r.additionalHires}`} tone={r.additionalHires > 0 ? 'text-danger-fg' : 'text-success-fg'} />
          <Stat label="Capacidade semanal em horas" value={formatDuration(r.capacityMinutes)} />
        </div>
      )}
      <p className="rounded-md bg-warn-soft p-3 text-sm text-warn-fg">
        Este cálculo é uma <strong>estimativa agregada</strong>. Ele não garante cobertura real por turno, função, horário ou intervalo.
        A viabilidade definitiva é avaliada pelo gerador de escalas.
      </p>
    </div>
  )
}
