import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, IconButton, cx } from './primitives'

/* ---------- Modal (diálogo nativo: foco preso, Esc fecha) ---------- */
export function Modal({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** true = largo; 'xl' = tela cheia em desktop (pré-visualizações) */
  wide?: boolean | 'xl'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={onClose}
      aria-label={title}
      className={cx(
        'm-auto max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-card p-0 shadow-overlay backdrop:bg-ink/40',
        wide === 'xl' ? 'max-w-[1280px]' : wide ? 'max-w-3xl' : 'max-w-lg',
      )}
    >
      {open && (
        <div className="p-6">
          <h2 className="mb-4 text-heading font-semibold">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  danger,
  onConfirm,
  onCancel,
  loading,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
  loading?: boolean
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel}>
      <div className="text-body text-muted-strong">{message}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button onClick={onCancel}>Cancelar</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

/* ---------- Drawer: painel lateral que NÃO bloqueia a tela (a grade continua visível) ---------- */
export function Drawer({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className="no-print fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] flex-col rounded-t-card border border-line bg-white shadow-overlay outline-none sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[400px] sm:rounded-none sm:border-y-0 sm:border-r-0"
    >
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 id={titleId} className="text-heading font-semibold">
          {title}
        </h2>
        <IconButton label="Fechar painel" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">{children}</div>
      {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-surface p-3">{footer}</footer>}
    </aside>
  )
}

/* ---------- Menu suspenso (ações de linha, menu do usuário) ---------- */
export interface MenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  icon?: ReactNode
}

export function Menu({
  label,
  items,
  trigger,
  align = 'right',
  className,
  triggerLabel,
}: {
  label: string
  /** nome acessível do botão; null = usa o próprio conteúdo visível (evita divergência com o texto à vista) */
  triggerLabel?: string | null
  items: MenuItem[]
  trigger: ReactNode
  align?: 'left' | 'right'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        root.current?.querySelector<HTMLButtonElement>('button[aria-haspopup]')?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    root.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const move = (dir: 1 | -1) => {
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
    const i = els.indexOf(document.activeElement as HTMLElement)
    els[(i + dir + els.length) % els.length]?.focus()
  }

  return (
    <div ref={root} className={cx('relative inline-block', className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={triggerLabel === null ? undefined : (triggerLabel ?? label)}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-9 items-center justify-center gap-1 rounded-control px-2 text-body hover:bg-surface-2"
      >
        {trigger}
      </button>
      {open && (
        <div
          id={listId}
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
            if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
          }}
          className={cx('absolute z-30 mt-1 w-56 overflow-hidden rounded-control border border-line bg-white py-1 shadow-overlay', align === 'right' ? 'right-0' : 'left-0')}
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false)
                it.onSelect()
              }}
              className={cx('flex w-full items-center gap-2 px-3 py-2 text-left text-body hover:bg-surface-2 focus:bg-surface-2 disabled:opacity-40', it.danger && 'text-danger-fg')}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
