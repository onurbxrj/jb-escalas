import { Badge, Card } from '@/components/ui'
import type { Tone } from '@/components/ui'
import type { DateStr } from '@/domain/calculations/dates'
import { formatHHMM } from '@/domain/calculations/time'
import type { Deficit, GenerationStatus, PeakCell, Violation, Warning } from '@/domain/scheduling/types'

/** Cor do selo de situação da escala (rótulos em `domain/scheduling/labels`). */
export const STATUS_TONE: Record<string, Tone> = { rascunho: 'warn', em_revisao: 'info', aprovada: 'ok', substituida: 'neutral', cancelada: 'neutral' }

export const GENERATION_LABEL: Record<GenerationStatus, { label: string; tone: Tone }> = {
  viavel: { label: 'Viável — cobertura atendida', tone: 'ok' },
  deficit_operacional: { label: 'Escala válida com déficit operacional', tone: 'warn' },
  inviavel_comprovado: { label: 'Inviável (comprovado)', tone: 'danger' },
  nao_encontrada_no_limite: { label: 'Solução não encontrada no limite de busca', tone: 'warn' },
  config_invalida: { label: 'Configuração insuficiente ou inválida', tone: 'danger' },
  manual: { label: 'Montada manualmente', tone: 'neutral' },
}

/** Sem cobertura cadastrada nada pode faltar: o selo não pode dizer que ela foi atendida. */
export function generationBadge(status: GenerationStatus, hasCoverage: boolean): { label: string; tone: Tone } {
  return status === 'viavel' && !hasCoverage ? { label: 'Viável — sem cobertura mínima cadastrada', tone: 'warn' } : GENERATION_LABEL[status]
}

export function DiagnosticsPanel({
  conflicts,
  deficits,
  peaks = [],
  warnings,
  diagnostics = [],
  names,
  label,
}: {
  conflicts: Violation[]
  deficits: Deficit[]
  peaks?: PeakCell[]
  warnings: Warning[]
  diagnostics?: string[]
  names: { shift: (id: string) => string; dept: (id: string) => string }
  label: (d: DateStr) => string
}) {
  const openPeaks = peaks.filter((p) => p.assigned < p.required)
  const none = openPeaks.length === 0 && conflicts.length === 0 && deficits.length === 0 && warnings.length === 0 && diagnostics.length === 0
  return (
    <div id="diagnostico" className="scroll-mt-4">
    <Card className="no-print">
      <h2 className="mb-2 text-heading font-semibold">Diagnóstico</h2>
      {none && <p className="text-body text-success-fg">Nenhum conflito, déficit ou aviso.</p>}
      {diagnostics.length > 0 && <ul className="mb-2 list-disc space-y-1 pl-5 text-body">{diagnostics.map((d) => <li key={d}>{d}</li>)}</ul>}
      {conflicts.length > 0 && (
        <div className="mb-3">
          <p className="mb-1 flex items-center gap-2 text-body font-semibold text-danger-fg">Violações obrigatórias <Badge tone="danger">{conflicts.length}</Badge></p>
          <ul className="max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-body">{conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
        </div>
      )}
      {deficits.length > 0 && (
        <div className="mb-3">
          <p className="mb-1 flex items-center gap-2 text-body font-semibold text-warn-fg">Déficit de cobertura <Badge tone="warn">{deficits.reduce((s, d) => s + d.missing, 0)}</Badge></p>
          <ul className="max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-body">
            {deficits.map((d, i) => (
              <li key={i}>{label(d.date)}: {names.dept(d.departmentId)}, turno {names.shift(d.shiftId)} — faltam {d.missing} (necessário {d.required}, alocado {d.assigned}).</li>
            ))}
          </ul>
        </div>
      )}
      {openPeaks.length > 0 && (
        <div className="mb-3">
          <p className="mb-1 flex items-center gap-2 text-body font-semibold text-warn-fg">Horários de pico <Badge tone="warn">{openPeaks.reduce((s, p) => s + p.required - p.assigned, 0)}</Badge></p>
          <ul className="max-h-48 list-disc space-y-0.5 overflow-auto pl-5 text-body">
            {openPeaks.map((p, i) => (
              <li key={i}>{label(p.date)}, {formatHHMM(p.start)}–{formatHHMM(p.end)}: {names.dept(p.departmentId)} — faltam {p.required - p.assigned} (necessário {p.required}, de turno {p.assigned}).</li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div>
          <p className="mb-1 text-body font-semibold">Avisos</p>
          <ul className="list-disc space-y-0.5 pl-5 text-body">{warnings.map((w, i) => <li key={i}>{w.message}</li>)}</ul>
        </div>
      )}
    </Card>
    </div>
  )
}
