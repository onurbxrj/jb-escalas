import { describe, expect, it } from 'vitest'
import { todayInSaoPaulo } from './today'

describe('todayInSaoPaulo (fuso America/Sao_Paulo)', () => {
  it('23h30 em Brasília ainda é o mesmo dia (UTC já virou)', () => {
    expect(todayInSaoPaulo(new Date('2026-03-03T02:30:00Z'))).toBe('2026-03-02')
  })
  it('meio-dia em Brasília', () => {
    expect(todayInSaoPaulo(new Date('2026-03-02T15:00:00Z'))).toBe('2026-03-02')
  })
})
