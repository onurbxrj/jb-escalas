import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'
import { cloneElement, createContext, useCallback, useContext, useId, useMemo, useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { Button, cx } from './primitives'

/* ---------- Alertas ---------- */
type AlertTone = 'info' | 'success' | 'warn' | 'danger'
const alertStyle: Record<AlertTone, { box: string; icon: ReactNode }> = {
  info: { box: 'border-info/30 bg-info-soft text-info-fg', icon: <Info className="size-4" aria-hidden /> },
  success: { box: 'border-success/30 bg-success-soft text-success-fg', icon: <CheckCircle2 className="size-4" aria-hidden /> },
  warn: { box: 'border-warn/30 bg-warn-soft text-warn-fg', icon: <AlertTriangle className="size-4" aria-hidden /> },
  danger: { box: 'border-danger/30 bg-danger-soft text-danger-fg', icon: <XCircle className="size-4" aria-hidden /> },
}

export function Alert({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: AlertTone
  title?: string
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const s = alertStyle[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-control border p-3 text-body', s.box, className)}
    >
      <span className="mt-0.5 shrink-0">{s.icon}</span>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Alert
      tone="danger"
      action={
        onRetry && (
          <Button size="sm" onClick={onRetry}>
            Tentar novamente
          </Button>
        )
      }
    >
      {message}
    </Alert>
  )
}

/* ---------- Carregamento ---------- */
export function Spinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 p-6 text-body text-muted-strong">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-control bg-surface-2', className)} />
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div role="status" aria-label="Carregando dados" className="overflow-hidden rounded-card border border-line bg-white">
      <div className="grid gap-4 border-b border-line bg-surface p-3" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} className="h-4" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-4 border-b border-line p-3 last:border-0" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} className="h-4" />
          ))}
        </div>
      ))}
    </div>
  )
}

export function CardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-label="Carregando indicadores" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-card border border-line bg-white p-4">
          <Skeleton className="mb-3 h-3 w-24" />
          <Skeleton className="h-8 w-16" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-card border border-dashed border-line-strong bg-white p-8 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-body text-muted-strong">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

/* ---------- Tooltip (CSS; aparece no hover e no foco) ---------- */
export function Tooltip({ text, children }: { text: string; children: ReactElement<Record<string, unknown>> }) {
  const id = useId()
  return (
    <span className="group relative inline-flex">
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1 hidden w-max max-w-64 -translate-x-1/2 rounded-control bg-ink px-2 py-1 text-caption text-white shadow-overlay group-focus-within:block group-hover:block"
      >
        {text}
      </span>
    </span>
  )
}

/* ---------- Toasts ---------- */
interface ToastItem {
  id: number
  tone: AlertTone
  title: string
  description?: string
}

const ToastContext = createContext<{ toast: (t: Omit<ToastItem, 'id'>) => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), [])
  const toast = useCallback(
    (t: Omit<ToastItem, 'id'>) => {
      const id = ++seq.current
      setItems((l) => [...l.slice(-3), { ...t, id }])
      window.setTimeout(() => dismiss(id), t.tone === 'danger' ? 9000 : 4500)
    },
    [dismiss],
  )
  const value = useMemo(() => ({ toast }), [toast])
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto">
            <Alert
              tone={t.tone}
              title={t.title}
              className="bg-white shadow-overlay"
              action={
                <button type="button" aria-label="Fechar aviso" className="rounded p-1 hover:bg-black/5" onClick={() => dismiss(t.id)}>
                  <X className="size-4" aria-hidden />
                </button>
              }
            >
              {t.description}
            </Alert>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast deve ser usado dentro de ToastProvider')
  return {
    success: (title: string, description?: string) => ctx.toast({ tone: 'success', title, description }),
    error: (title: string, description?: string) => ctx.toast({ tone: 'danger', title, description }),
    info: (title: string, description?: string) => ctx.toast({ tone: 'info', title, description }),
    warn: (title: string, description?: string) => ctx.toast({ tone: 'warn', title, description }),
  }
}
