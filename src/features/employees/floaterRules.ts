import type { FloaterConfig } from '@/services/db'

/** Avisos do cadastro (não impedem salvar): dias fixos demais e semana sem dia livre. */
export function floaterWarnings(c: FloaterConfig, fixedDaysOff: number[]): string[] {
  const out: string[] = []
  if (c.storeIds.length === 0) return out
  if (c.fixed.length > 5) out.push(`Há ${c.fixed.length} dias fixos, mas a semana 5x2 tem só 5 dias de trabalho.`)
  const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !fixedDaysOff.includes(d) && !c.fixed.some((f) => f.weekday === d))
  if (free.length === 0) out.push('Nenhum dia livre: o gerador só usará os dias fixos.')
  return out
}

/** O que vai para o banco: dia fixo só na origem ou numa loja coberta (e só se cobrir alguma); funções sem repetição. */
export function cleanFloater(c: FloaterConfig, homeStoreId: string): FloaterConfig {
  const fixed = c.storeIds.length === 0 ? [] : c.fixed.filter((f) => f.storeId === homeStoreId || c.storeIds.includes(f.storeId))
  const roles = c.roles.filter((r, i) => c.roles.findIndex((x) => x.departmentId === r.departmentId && x.jobRoleId === r.jobRoleId) === i)
  return { storeIds: c.storeIds.filter((s) => s !== homeStoreId), fixed, roles }
}
