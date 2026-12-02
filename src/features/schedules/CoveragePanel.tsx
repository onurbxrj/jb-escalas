import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { WEEKDAY_SHORT, weekdayMon0, dm } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { formatHHMM } from '@/domain/calculations/time'
import { describeDeficit } from '@/domain/scheduling/insights'
import type { CoverageSummary } from '@/domain/scheduling/insights'
import type { PeakCell } from '@/domain/scheduling/types'
import { Alert, Badge, Card } from '@/components/ui'


function PeakList({ peaks, deptName }: { peaks: PeakCell[]; deptName: (id: string) => string }) {
  if (peaks.length === 0) return null
  return (
    <section aria-label="Horários de pico" className="space-y-1">
      <h3 className="font-semibold">Horários de pico</h3>
      <ul className="space-y-1 text-body">
        {peaks.map((c, i) => {
          const missing = Math.max(0, c.required - c.assigned)
          return (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <span className="num">{WEEKDAY_SHORT[weekdayMon0(c.date)]} {dm(c.date)}, {formatHHMM(c.start)}–{formatHHMM(c.end)}</span> {deptName(c.departmentId)}: {c.assigned}/{c.required}
              <Badge tone={missing ? 'warn' : 'ok'}>{missing ? `Faltam ${missing}` : 'Atendido'}</Badge>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function CoveragePanel({
  summary,
  peaks,
  deptName,
  shiftName,
  selectedDay,
  onSelectDay,
}: {
  summary: CoverageSummary
  peaks: PeakCell[]
  deptName: (id: string) => string
  shiftName: (id: string) => string
  selectedDay: DateStr | null
  onSelectDay: (d: DateStr | null) => void
}) {
  const depts = [...new Set(summary.days.flatMap((d) => d.byDepartment.map((x) => x.departmentId)))].sort((a, b) => deptName(a).localeCompare(deptName(b), 'pt-BR'))
  const detail = summary.days.find((d) => d.date === selectedDay)
  const hasRequirements = summary.days.some((d) => d.required > 0)

  if (!hasRequirements) {
    return (
      <Card className="space-y-3">
        <h2 className="text-heading font-semibold">Cobertura operacional</h2>
        <p className="text-body text-muted-strong">Nenhuma cobertura mínima foi configurada para esta loja. Configure em Lojas → Cobertura mínima para acompanhar o déficit.</p>
        <PeakList peaks={peaks} deptName={deptName} />
      </Card>
    )
  }

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-heading font-semibold">Cobertura operacional</h2>
        <p className="text-caption text-muted-strong">Escalados/necessários · <span className="font-semibold text-warn-fg">−N</span> déficit · <span className="font-semibold text-info-fg">+N</span> excedente</p>
      </div>

      {summary.totalMissing > 0 ? (
        <Alert tone="warn" title={`${summary.totalMissing} posto${summary.totalMissing > 1 ? 's' : ''} sem cobertura em ${summary.deficitDays.length} dia${summary.deficitDays.length > 1 ? 's' : ''}`}>
          Selecione um dia na tabela para ver exatamente o que falta.
        </Alert>
      ) : (
        <Alert tone="success" title="Todos os postos estão cobertos no período exibido." />
      )}

      <div className="relative overflow-x-auto rounded-control border border-line">
        <table className="w-full border-separate border-spacing-0 text-body" aria-label="Cobertura por dia e setor">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 min-w-[170px] border-b border-r border-line bg-surface px-3 py-1.5 text-left text-caption font-semibold uppercase tracking-wide text-muted-strong">Setor</th>
              {summary.days.map((d) => (
                <th key={d.date} scope="col" className={`min-w-[66px] border-b border-line px-1 py-1.5 text-center ${d.date === selectedDay ? 'bg-brand-soft' : 'bg-surface'}`}>
                  <button type="button" onClick={() => onSelectDay(d.date === selectedDay ? null : d.date)} aria-pressed={d.date === selectedDay} className="w-full rounded-control px-1 hover:bg-black/5" aria-label={`${WEEKDAY_SHORT[weekdayMon0(d.date)]} ${dm(d.date)}: detalhes da cobertura`}>
                    <span className="block text-caption font-semibold uppercase">{WEEKDAY_SHORT[weekdayMon0(d.date)]}</span>{' '}
                    <span className="num block text-caption">{dm(d.date)}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="font-semibold">
              <th scope="row" className="sticky left-0 z-10 border-b border-r border-line bg-surface-2 px-3 py-1.5 text-left">Total</th>
              {summary.days.map((d) => (
                <Cell key={d.date} assigned={d.assigned} required={d.required} missing={d.missing} excess={d.excess} bg="bg-surface-2" onClick={() => onSelectDay(d.date)} label={`${dm(d.date)} total`} />
              ))}
            </tr>
            {depts.map((dept) => (
              <tr key={dept}>
                <th scope="row" className="sticky left-0 z-10 border-b border-r border-line bg-white px-3 py-1.5 text-left font-medium">{deptName(dept)}</th>
                {summary.days.map((d) => {
                  const x = d.byDepartment.find((y) => y.departmentId === dept)
                  return x ? (
                    <Cell key={d.date} assigned={x.assigned} required={x.required} missing={x.missing} bg="bg-white" onClick={() => onSelectDay(d.date)} label={`${dm(d.date)} ${deptName(dept)}`} />
                  ) : (
                    <td key={d.date} className="border-b border-line text-center text-muted">—</td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <PeakList peaks={peaks} deptName={deptName} />

      {detail && (
        <section aria-label={`Detalhes de ${dm(detail.date)}`} className="rounded-control border border-line bg-surface p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">
              {WEEKDAY_SHORT[weekdayMon0(detail.date)]} {dm(detail.date)}: {detail.assigned}/{detail.required} postos cobertos
              {detail.excess > 0 && <span className="ml-2 text-info-fg">+{detail.excess} excedente</span>}
            </h3>
            <button type="button" className="text-caption underline" onClick={() => onSelectDay(null)}>Fechar</button>
          </div>
          {detail.missing === 0 ? (
            <p className="flex items-center gap-2 text-body text-success-fg"><CheckCircle2 className="size-4" aria-hidden /> Todos os postos deste dia estão cobertos.</p>
          ) : (
            <ul className="space-y-1 text-body">
              {detail.byDepartment.flatMap((dp) =>
                dp.rows.filter((r) => r.missing > 0).map((r) => (
                  <li key={`${dp.departmentId}${r.shiftId}${r.jobRoleId}`} className="flex items-start gap-2 text-warn-fg">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {describeDeficit({ missing: r.missing, shift: shiftName(r.shiftId), department: deptName(dp.departmentId), date: detail.date })}
                  </li>
                )),
              )}
            </ul>
          )}
        </section>
      )}
    </Card>
  )
}

function Cell({ assigned, required, missing, excess, bg, onClick, label }: { assigned: number; required: number; missing: number; excess?: number; bg: string; onClick: () => void; label: string }) {
  const bad = missing > 0
  const shown = `${assigned}/${required}${bad ? ` −${missing}` : excess ? ` +${excess}` : ''}`
  return (
    <td className={`border-b border-line p-0 text-center ${bad ? 'bg-warn-soft' : bg}`}>
      <button type="button" onClick={onClick} aria-label={`${shown}. ${label}: ${assigned} de ${required}${bad ? `, déficit ${missing}` : ''}${!bad && excess ? `, excedente ${excess}` : ''}`} className="num flex min-h-9 w-full items-center justify-center gap-1 px-1 hover:brightness-95">
        <span className={bad ? 'font-semibold text-warn-fg' : ''}>{assigned}/{required}</span>{' '}
        {bad && <span className="text-caption font-semibold text-warn-fg">−{missing}</span>}
        {!bad && excess ? <span className="text-caption font-semibold text-info-fg">+{excess}</span> : null}
      </button>
    </td>
  )
}
