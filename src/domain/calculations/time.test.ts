import { describe, expect, it } from 'vitest'
import { formatDuration, formatHHMM, netShiftMinutes, parseHHMM } from './time'

describe('time (TEST-004 jornada líquida)', () => {
  it('converte HH:MM em minutos inteiros e volta', () => {
    expect(parseHHMM('07:00')).toBe(420)
    expect(parseHHMM('09:36')).toBe(576)
    expect(formatHHMM(1020)).toBe('17:00')
  })

  it('rejeita horário inválido', () => {
    expect(() => parseHHMM('25:00')).toThrow()
    expect(() => parseHHMM('7h')).toThrow()
  })

  it('calcula jornada líquida de abertura: 07:00-16:24 com 1h = 8h24', () => {
    const net = netShiftMinutes('07:00', '16:24', 60)
    expect(net).toBe(504)
    expect(formatDuration(net)).toBe('8h24')
  })

  it('calcula fechamento 09:36-19:00 com 1h = 8h24', () => {
    expect(netShiftMinutes('09:36', '19:00', 60)).toBe(504)
  })

  it('rejeita turno que cruza a meia-noite (saída <= entrada)', () => {
    expect(() => netShiftMinutes('22:00', '06:00', 60)).toThrow(/mesmo dia/)
  })

  it('rejeita intervalo maior que a jornada', () => {
    expect(() => netShiftMinutes('08:00', '09:00', 120)).toThrow()
  })
})
