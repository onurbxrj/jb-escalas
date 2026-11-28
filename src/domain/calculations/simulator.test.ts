import { describe, expect, it } from 'vitest'
import { simulate5x2 } from './simulator'

describe('simulador 5x2 (TEST-023)', () => {
  it('exemplo do prompt: 8 funcionários, 7 dias, 6 por dia', () => {
    const r = simulate5x2({
      employeeWeeklyMinutes: Array(8).fill(2640),
      minPerDay: [6, 6, 6, 6, 6, 6, 6],
    })
    expect(r.capacityPersonDays).toBe(40)
    expect(r.demandPersonDays).toBe(42)
    expect(r.balancePersonDays).toBe(-2)
    expect(r.deficitPersonDays).toBe(2)
    expect(r.theoreticalMinTeam).toBe(9)
    expect(r.additionalHires).toBe(1)
    expect(r.capacityMinutes).toBe(8 * 2640)
  })

  it('sobra quando equipe é maior que o necessário', () => {
    const r = simulate5x2({
      employeeWeeklyMinutes: Array(10).fill(2640),
      minPerDay: [4, 4, 4, 4, 4, 4, 4],
    })
    expect(r.balancePersonDays).toBe(22)
    expect(r.deficitPersonDays).toBe(0)
    expect(r.additionalHires).toBe(0)
    expect(r.theoreticalMinTeam).toBe(6)
  })

  it('dias fechados têm necessidade zero', () => {
    const r = simulate5x2({
      employeeWeeklyMinutes: [2640, 2640],
      minPerDay: [2, 2, 2, 2, 2, 2, 0],
    })
    expect(r.demandPersonDays).toBe(12)
    expect(r.theoreticalMinTeam).toBe(3)
    expect(r.additionalHires).toBe(1)
  })

  it('sem funcionários: tudo é déficit', () => {
    const r = simulate5x2({ employeeWeeklyMinutes: [], minPerDay: [1, 1, 1, 1, 1, 0, 0] })
    expect(r.capacityPersonDays).toBe(0)
    expect(r.additionalHires).toBe(1)
  })
})
