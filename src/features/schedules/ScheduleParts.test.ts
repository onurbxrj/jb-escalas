import { describe, expect, it } from 'vitest'
import { generationBadge } from './ScheduleParts'

describe('selo da geração', () => {
  it('não diz "cobertura atendida" quando não há cobertura cadastrada', () => {
    expect(generationBadge('viavel', false)).toEqual({ label: 'Viável — sem cobertura mínima cadastrada', tone: 'warn' })
  })
  it('mantém o selo quando há cobertura', () => {
    expect(generationBadge('viavel', true)).toEqual({ label: 'Viável — cobertura atendida', tone: 'ok' })
  })
  it('escala manual tem selo próprio, com ou sem cobertura', () => {
    expect(generationBadge('manual', true)).toEqual({ label: 'Montada manualmente', tone: 'neutral' })
  })
  it('outras situações não mudam', () => {
    expect(generationBadge('deficit_operacional', false).tone).toBe('warn')
  })
})
