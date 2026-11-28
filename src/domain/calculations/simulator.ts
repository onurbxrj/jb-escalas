/** Simulador 5x2: estimativa agregada. Não garante cobertura real por turno, função ou horário. */

export interface SimulatorInput {
  /** Jornada semanal contratual (minutos) de cada funcionário disponível. */
  employeeWeeklyMinutes: number[]
  /** Mínimo de funcionários por dia da semana (7 posições; 0 = loja fechada). */
  minPerDay: number[]
}

export interface SimulatorResult {
  capacityPersonDays: number
  demandPersonDays: number
  /** capacidade − necessidade (negativo = déficit). */
  balancePersonDays: number
  deficitPersonDays: number
  theoreticalMinTeam: number
  additionalHires: number
  capacityMinutes: number
}

const WORK_DAYS_PER_WEEK = 5

export function simulate5x2(input: SimulatorInput): SimulatorResult {
  const team = input.employeeWeeklyMinutes.length
  const capacityPersonDays = team * WORK_DAYS_PER_WEEK
  const demandPersonDays = input.minPerDay.reduce((a, b) => a + b, 0)
  const balancePersonDays = capacityPersonDays - demandPersonDays
  const theoreticalMinTeam = Math.ceil(demandPersonDays / WORK_DAYS_PER_WEEK)
  return {
    capacityPersonDays,
    demandPersonDays,
    balancePersonDays,
    deficitPersonDays: Math.max(0, -balancePersonDays),
    theoreticalMinTeam,
    additionalHires: Math.max(0, theoreticalMinTeam - team),
    capacityMinutes: input.employeeWeeklyMinutes.reduce((a, b) => a + b, 0),
  }
}
