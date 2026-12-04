import { formatHHMM } from '../calculations/time'
import type { Entry } from './types'

/** Situação da escala (status do banco) para exibição. */
export const STATUS_LABEL: Record<string, string> = {
  rascunho: 'Rascunho',
  em_revisao: 'Em revisão',
  aprovada: 'Aprovada',
  substituida: 'Substituída',
  cancelada: 'Cancelada',
}

/** Situação em maiúsculas, como sai nos documentos exportados (ex.: "EM REVISÃO"). */
export const statusUpper = (status: string) => (STATUS_LABEL[status] ?? status).toUpperCase()

/** Texto da célula: informação nunca depende só da cor. */
export function cellLabel(e: Entry | undefined): string {
  if (!e) return '—'
  switch (e.kind) {
    case 'trabalho':
      return e.start !== undefined && e.end !== undefined ? `${formatHHMM(e.start)}–${formatHHMM(e.end)}` : 'Trabalho'
    case 'folga':
      return 'Folga'
    case 'ferias':
      return 'Férias'
    case 'afastamento':
      return 'Afastamento'
    case 'indisponivel':
      return 'Indisponível'
    case 'outra_loja':
      return 'Em outra loja'
  }
}
