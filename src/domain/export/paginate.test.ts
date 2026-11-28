import { describe, expect, it } from 'vitest'
import { buildDocument } from './build'
import { baseOptions, makeDataset } from './fixtures'
import { chunkTable } from './paginate'

const WEEK = ['2026-12-07', '2026-12-13'] as const
const table = (n: number) => buildDocument(makeDataset(n, ...WEEK), baseOptions(...WEEK)).sections[0]!.tables[0]!
const isGroup = (r: { kind?: string }[]) => r[0]?.kind === 'group'

describe('chunkTable (imagens legíveis em equipes grandes)', () => {
  it('não divide quando cabe', () => {
    const t = table(5)
    expect(chunkTable(t, 40)).toEqual([t])
  })

  it('preserva todas as linhas, em ordem, sem repetir', () => {
    const t = table(50)
    const chunks = chunkTable(t, 12)
    expect(chunks.length).toBeGreaterThan(3)
    expect(chunks.flatMap((c) => c.body)).toEqual(t.body)
    for (const c of chunks) expect(c.body.length).toBeLessThanOrEqual(12)
  })

  it('nenhum bloco termina em linha de grupo (setor órfão)', () => {
    for (const rows of [5, 7, 9, 12]) {
      for (const c of chunkTable(table(30), rows)) expect(isGroup(c.body[c.body.length - 1]!)).toBe(false)
    }
  })

  it('cabeçalho e pesos de coluna são mantidos em todos os blocos', () => {
    const t = table(30)
    for (const c of chunkTable(t, 10)) {
      expect(c.head).toBe(t.head)
      expect(c.weights).toBe(t.weights)
    }
  })
})
