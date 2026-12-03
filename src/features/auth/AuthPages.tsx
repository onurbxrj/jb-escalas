import { zodResolver } from '@hookform/resolvers/zod'
import { FileDown, RefreshCw, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '@/app/auth'
import { Button, ErrorBox, Field, Input, Spinner } from '@/components/ui'
import { friendlyError, supabase, supabaseConfigured } from '@/lib/supabase'

const WEEK = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM']
const ROWS = 7

/** A própria escala 5x2 como desenho: cinco dias cheios, dois de folga, girando pela equipe. */
function RotationMotif() {
  return (
    <div aria-hidden className="grid grid-cols-7 gap-2">
      {WEEK.map((d) => <span key={d} className="pb-1 text-center text-caption font-semibold text-white/60">{d}</span>)}
      {Array.from({ length: ROWS * 7 }, (_, i) => {
        const row = Math.floor(i / 7)
        const off = (i % 7) === (row + 5) % 7 || (i % 7) === (row + 6) % 7
        // as células entram em diagonal, como a folga que gira pela equipe
        return <span key={i} style={{ animationDelay: `${300 + (row + (i % 7)) * 45}ms` }} className={`h-10 animate-cell-in rounded-control ${off ? 'bg-brand' : 'bg-white/10'}`} />
      })}
    </div>
  )
}

function Mark({ onDark }: { onDark?: boolean }) {
  return (
    <p className="flex items-center gap-3">
      <span aria-hidden className={`flex size-10 items-center justify-center rounded-control text-body font-bold ${onDark ? 'bg-brand text-ink' : 'bg-ink text-brand'}`}>JB</span>
      <span className={`text-heading font-bold tracking-tight ${onDark ? 'text-white' : 'text-fg'}`}>JB Escalas</span>
    </p>
  )
}

const POINTS = [
  { icon: RefreshCw, text: 'Folgas e domingos em rodízio pela equipe' },
  { icon: ShieldCheck, text: 'Cobertura mínima e horário de pico conferidos' },
  { icon: FileDown, text: 'PDF, Excel, imagem e texto para WhatsApp' },
]

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-full bg-white lg:grid-cols-[minmax(420px,5fr)_7fr]">
      <main className="flex flex-col px-6 py-6 sm:px-12 sm:py-12">
        <Mark />
        <div className="mx-auto flex w-full max-w-sm flex-1 animate-fade-up flex-col justify-center py-12">
          <h1 className="text-title font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 mb-6 text-body text-muted-strong">{subtitle}</p>}
          {!subtitle && <div className="mb-6" />}
          {!supabaseConfigured && (
            <ErrorBox message="Configuração ausente: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example)." />
          )}
          {children}
        </div>
        <p className="text-caption text-muted">Grupo JB Pescados · acesso restrito à equipe autorizada</p>
      </main>
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-white lg:flex">
        <div className="max-w-xl animate-fade-up" style={{ animationDelay: '120ms' }}>
          <p className="max-w-md text-display font-bold tracking-tight text-balance">
            Escala 5x2 sem <span className="text-brand">buraco</span> no balcão.
          </p>
          <p className="mt-4 max-w-md text-heading text-white/75">Monta a semana, confere as regras e mostra quem falta, dia por dia e turno por turno.</p>
          <ul className="mt-8 space-y-3">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex animate-fade-up items-center gap-3 text-body" style={{ animationDelay: `${260 + POINTS.findIndex((p) => p.text === text) * 90}ms` }}>
                <Icon className="size-5 shrink-0 text-brand" aria-hidden /> {text}
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-12 -mb-24">
          <RotationMotif />
        </div>
      </aside>
    </div>
  )
}

const loginSchema = z.object({
  email: z.string().min(1, 'Informe o e-mail.').email('E-mail inválido.'),
  password: z.string().min(1, 'Informe a senha.'),
})

export function LoginPage() {
  const { session, loading } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema) })

  if (loading) return <Spinner />
  if (session) return <Navigate to="/" replace />

  return (
    <Shell title="Acesse sua conta" subtitle="Entre para gerenciar as escalas da sua loja.">
      <form
        className="space-y-3"
        onSubmit={handleSubmit(async (v) => {
          setError(null)
          const { error: e } = await supabase.auth.signInWithPassword(v)
          if (e) setError(friendlyError(e))
        })}
        noValidate
      >
        <Field label="E-mail" error={errors.email?.message}>
          {(id) => <Input id={id} type="email" autoComplete="username" {...register('email')} />}
        </Field>
        <Field label="Senha" error={errors.password?.message}>
          {(id) => <Input id={id} type="password" autoComplete="current-password" {...register('password')} />}
        </Field>
        {error && <ErrorBox message={error} />}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          Entrar
        </Button>
        <p className="text-center text-body">
          <Link to="/recuperar-senha" className="text-muted-strong underline underline-offset-4">
            Esqueci minha senha
          </Link>
        </p>
      </form>
    </Shell>
  )
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(z.object({ email: z.string().min(1, 'Informe o e-mail.').email('E-mail inválido.') })) })

  return (
    <Shell title="Recuperar senha" subtitle="Enviaremos um link para o seu e-mail.">
      {sent ? (
        <p className="text-body">Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.</p>
      ) : (
        <form
          className="space-y-3"
          noValidate
          onSubmit={handleSubmit(async ({ email }) => {
            setError(null)
            const { error: e } = await supabase.auth.resetPasswordForEmail(email, {
              redirectTo: `${window.location.origin}/redefinir-senha`,
            })
            if (e) setError(friendlyError(e))
            else setSent(true)
          })}
        >
          <Field label="E-mail" error={errors.email?.message}>
            {(id) => <Input id={id} type="email" {...register('email')} />}
          </Field>
          {error && <ErrorBox message={error} />}
          <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
            Enviar link
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-body">
        <Link to="/login" className="text-muted-strong underline underline-offset-4">
          Voltar ao login
        </Link>
      </p>
    </Shell>
  )
}

const resetSchema = z
  .object({
    password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não conferem.' })

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const { session, loading } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(resetSchema) })

  if (loading) return <Spinner />
  return (
    <Shell title="Criar nova senha">
      {!session ? (
        <p className="text-body">Abra o link enviado por e-mail para redefinir a senha.</p>
      ) : (
        <form
          className="space-y-3"
          noValidate
          onSubmit={handleSubmit(async ({ password }) => {
            setError(null)
            const { error: e } = await supabase.auth.updateUser({ password })
            if (e) setError(friendlyError(e))
            else navigate('/', { replace: true })
          })}
        >
          <Field label="Nova senha" error={errors.password?.message}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" {...register('password')} />}
          </Field>
          <Field label="Confirmar senha" error={errors.confirm?.message}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" {...register('confirm')} />}
          </Field>
          {error && <ErrorBox message={error} />}
          <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
            Salvar senha
          </Button>
        </form>
      )}
    </Shell>
  )
}
