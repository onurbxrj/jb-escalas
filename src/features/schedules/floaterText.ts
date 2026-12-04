import type { FloaterSummary } from '@/services/floaters'

const WD = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']

/** "Wagner (origem JB; fixo ter na VK; cobre VK)" */
export function floaterLine(f: FloaterSummary): string {
  const fixed = f.fixed.length > 0 ? `fixo ${f.fixed.map((x) => `${WD[x.weekday] ?? ''} ${x.here ? 'aqui' : `na ${x.storeName}`}`).join(', ')}` : null
  return `${f.name} (${[`origem ${f.homeName}`, fixed, `cobre ${f.coverNames.join(', ')}`].filter(Boolean).join('; ')})`
}

/** Na origem, com loja coberta ainda sem escala: sugere a ordem de geração. */
export function orderHint(list: FloaterSummary[]): string | null {
  const pending = [...new Set(list.filter((f) => f.here === 'origem').flatMap((f) => f.pendingStores))]
  if (pending.length === 0) return null
  return `Gere ${pending.join(', ')} antes desta loja: até lá, os dias livres do folguista ficam reservados.`
}
