import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from './primitives'

/** Classes de tabela padronizadas (cabeçalho em surface, linhas com borda discreta). */
export const tableCls = {
  /** some com `table`: no celular cada linha vira um bloco (use data-label e data-actions nas células) */
  cards: 'table-cards',
  // relative: conteúdo posicionado (ex.: sr-only) fica contido e não alarga a página
  wrap: 'relative overflow-x-auto rounded-card border border-line bg-white shadow-card',
  table: 'w-full text-left text-body [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-surface [&_tbody_tr:last-child_td]:border-b-0',
  th: 'whitespace-nowrap border-b border-line bg-surface px-3 py-2 text-caption font-semibold uppercase tracking-wide text-muted-strong',
  td: 'border-b border-line px-3 py-2.5 align-middle',
}

/** Paginação simples; esconde-se quando há uma única página. */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number
  pageSize: number
  total: number
  onPage: (p: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <nav aria-label="Paginação" className="mt-3 flex items-center justify-between text-body text-muted-strong">
      <span aria-live="polite">
        {from}–{to} de {total}
      </span>
      <div className="flex items-center gap-1">
        <IconButton label="Página anterior" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="size-4" aria-hidden />
        </IconButton>
        <span className="num px-2">
          {page} / {pages}
        </span>
        <IconButton label="Próxima página" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          <ChevronRight className="size-4" aria-hidden />
        </IconButton>
      </div>
    </nav>
  )
}
