import { describe, expect, it } from 'vitest'
import { floaterLine, orderHint } from './floaterText'
import type { FloaterSummary } from '@/services/floaters'

const wagner: FloaterSummary = {
  id: 'w', name: 'Wagner', here: 'origem', homeName: 'JB', coverNames: ['VK'],
  fixed: [{ weekday: 1, storeName: 'VK', here: false }], pendingStores: ['VK'],
}

describe('assistente: folguistas', () => {
  it('descreve origem, dias fixos e lojas cobertas', () => {
    expect(floaterLine(wagner)).toBe('Wagner (origem JB; fixo ter na VK; cobre VK)')
    expect(floaterLine({ ...wagner, here: 'coberta', fixed: [{ weekday: 3, storeName: 'VK', here: true }], pendingStores: [] })).toBe('Wagner (origem JB; fixo qui aqui; cobre VK)')
    expect(floaterLine({ ...wagner, fixed: [] })).toBe('Wagner (origem JB; cobre VK)')
  })

  it('sugere gerar as lojas cobertas antes da origem', () => {
    expect(orderHint([wagner])).toBe('Gere VK antes desta loja: até lá, os dias livres do folguista ficam reservados.')
    expect(orderHint([{ ...wagner, pendingStores: [] }])).toBeNull()
    expect(orderHint([{ ...wagner, here: 'coberta' }])).toBeNull()
  })
})
