import type { DocTable } from './types'

/**
 * Divide uma tabela em blocos de até `maxRows` linhas de dados, repetindo o cabeçalho (feito pelo
 * renderizador) e sem deixar uma linha de grupo (setor/funcionário) órfã no fim de um bloco.
 * Usado pela exportação em imagem (PNG), onde cada imagem precisa ser legível no celular.
 */
export function chunkTable(table: DocTable, maxRows: number): DocTable[] {
  if (table.body.length <= maxRows) return [table]
  const chunks: DocTable[] = []
  let cur: DocTable['body'] = []
  const flush = () => {
    if (cur.length) chunks.push({ ...table, body: cur })
    cur = []
  }
  for (const row of table.body) {
    const isGroup = row[0]?.kind === 'group'
    if (cur.length >= maxRows) {
      // não termina um bloco em linha de grupo: leva o grupo junto para o próximo
      const carry: DocTable['body'] = []
      while (cur.length && cur[cur.length - 1]?.[0]?.kind === 'group') carry.unshift(cur.pop() as DocTable['body'][number])
      flush()
      cur = carry
    }
    // um grupo que cairia na última linha de espaço é adiado para o próximo bloco
    if (isGroup && cur.length >= maxRows - 1) flush()
    cur.push(row)
  }
  flush()
  return chunks
}
