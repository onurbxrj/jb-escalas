import { Children, cloneElement, forwardRef, isValidElement, useId } from 'react'
import type {
  ComponentType,
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactElement,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { Loader2 } from 'lucide-react'

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ')

/* ---------- Botões ---------- */
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
type Size = 'sm' | 'md'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-ink font-semibold shadow-card hover:bg-brand-hover',
  secondary: 'bg-white text-fg border border-line-strong hover:bg-surface-2',
  danger: 'bg-danger text-white font-semibold hover:bg-danger-fg',
  ghost: 'text-fg hover:bg-surface-2',
}
const sizes: Record<Size, string> = {
  sm: 'min-h-8 px-3 py-1 text-caption',
  md: 'min-h-10 px-4 py-2 text-body max-sm:min-h-11',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

/** Botão só com ícone: o nome acessível (`label`) é obrigatório. */
export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      {...rest}
      className={cx(
        'inline-flex size-10 items-center justify-center rounded-control text-fg transition-colors hover:bg-surface-2 disabled:opacity-50',
        className,
      )}
    >
      {children}
    </button>
  )
}

/* ---------- Campos ---------- */
const fieldCls =
  'w-full rounded-control border border-line-strong bg-white px-3 py-2 text-body text-fg placeholder:text-muted disabled:bg-surface-2 disabled:text-muted-strong [&[readonly]]:border-line [&[readonly]]:bg-surface-2 [&[readonly]]:text-muted-strong aria-[invalid=true]:border-danger max-sm:min-h-11'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...p },
  ref,
) {
  return <input ref={ref} {...p} className={cx(fieldCls, className)} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, ...p },
  ref,
) {
  return <select ref={ref} {...p} className={cx(fieldCls, className)} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...p }, ref) {
    return <textarea ref={ref} rows={3} {...p} className={cx(fieldCls, className)} />
  },
)

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }>(
  function Checkbox({ label, className, ...p }, ref) {
    return (
      <label className={cx('inline-flex min-h-6 cursor-pointer items-center gap-2 text-body', className)}>
        <input ref={ref} type="checkbox" {...p} className="size-4 rounded border-line-strong accent-ink" />
        <span>{label}</span>
      </label>
    )
  },
)

/**
 * Rótulo + campo + dica/erro. Liga rótulo, `aria-invalid` e `aria-describedby` automaticamente
 * ao elemento devolvido por `children(id)`.
 */
export function Field({
  label,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: string
  /** marca com asterisco (só visual) e informa aria-required */
  required?: boolean
  error?: string
  hint?: string
  children: (id: string) => ReactNode
  className?: string
}) {
  const id = useId()
  const msgId = `${id}-msg`
  const control = children(id)
  const enhanced =
    isValidElement(control) && (error || hint || required)
      ? cloneElement(control as ReactElement<Record<string, unknown>>, {
          'aria-invalid': error ? true : undefined,
          'aria-describedby': error || hint ? msgId : undefined,
          'aria-required': required || undefined,
        })
      : control
  return (
    <div className={cx('space-y-1', className)}>
      <label htmlFor={id} className={cx('block text-body font-medium', required && "after:ml-0.5 after:text-danger-fg after:content-['*']")}>
        {label}
      </label>
      {Children.only(enhanced)}
      {(error || hint) && (
        <p id={msgId} role={error ? 'alert' : undefined} className={cx('text-caption', error ? 'text-danger-fg' : 'text-muted')}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}

/** Barra de ações presa ao rodapé: o próximo passo fica sempre à vista. */
export function ActionBar({ children }: { children: ReactNode }) {
  return <div className="no-print sticky -bottom-4 z-20 -mx-4 -mb-4 flex flex-wrap items-center justify-between gap-2 border-t border-line bg-white px-4 py-3 md:-bottom-6 md:-mx-6 md:-mb-6 md:px-6">{children}</div>
}

/** Rodapé de formulário dentro de Modal: Cancelar e Salvar ficam visíveis durante a rolagem. */
export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-6 py-4">{children}</div>
}

/* ---------- Superfícies ---------- */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('rounded-card border border-line bg-white p-4 shadow-card', className)}>{children}</section>
}

const tones = {
  neutral: 'bg-surface-2 text-muted-strong',
  ok: 'bg-success-soft text-success-fg',
  danger: 'bg-danger-soft text-danger-fg',
  warn: 'bg-warn-soft text-warn-fg',
  info: 'bg-info-soft text-info-fg',
  purple: 'bg-leave-soft text-leave-fg',
  brand: 'bg-brand-soft text-ink',
} as const
export type Tone = keyof typeof tones

/** Selo; `dot` mostra um ponto na cor do tom (útil para situação). */
export function Badge({ tone = 'neutral', dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-caption font-medium', tones[tone])}>
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
  icon: Icon,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  icon?: ComponentType<{ className?: string }>
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-card bg-ink text-brand shadow-raised">
            <Icon className="size-5" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-title font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="text-body text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Alternância de opções exclusivas (ex.: Semanal | Mensal). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-control border border-line-strong bg-white">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-9 px-3 text-body max-sm:min-h-11',
            value === o.value ? 'bg-ink font-medium text-white' : 'text-fg hover:bg-surface-2',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
