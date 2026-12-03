import { addDays } from '@/domain/calculations/dates'

export interface WeekSchedule {
  id: string
  store_id: string
  period_start: string
  period_end: string
  status: string
  version: number
}

const RANK: Record<string, number> = { aprovada: 3, em_revisao: 2, rascunho: 1 }

/** Escala que vale para a semana (seg–dom) da loja: aprovada > em revisão > rascunho; empate, a versão mais nova. */
export function scheduleForWeek<T extends WeekSchedule>(list: T[], storeId: string, weekStart: string): T | null {
  const weekEnd = addDays(weekStart, 6)
  return (
    list
      .filter((s) => s.store_id === storeId && RANK[s.status] && s.period_start <= weekEnd && s.period_end >= weekStart)
      .sort((a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0) || b.version - a.version)[0] ?? null
  )
}
