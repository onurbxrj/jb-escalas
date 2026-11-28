import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useNavigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '@/app/auth'
import { Button, ErrorBox, Field, Input, Spinner } from '@/components/ui'
import { friendlyError, supabase, supabaseConfigured } from '@/lib/supabase'

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-surface p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <p className="mb-1 text-2xl font-bold">
          JB <span className="rounded bg-brand px-1">Escalas</span>
        </p>
        <h1 className="mb-4 text-sm text-muted">{title}</h1>
        {!supabaseConfigured && (
          <ErrorBox message="Configuração ausente: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example)." />
        )}
        {children}
      </div>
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
    <Shell title="Entre para gerenciar as escalas.">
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
        <p className="text-center text-sm">
          <Link to="/recuperar-senha" className="text-muted underline">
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
    <Shell title="Recuperar senha">
      {sent ? (
        <p className="text-sm">Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.</p>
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
      <p className="mt-4 text-center text-sm">
        <Link to="/login" className="text-muted underline">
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
        <p className="text-sm">Abra o link enviado por e-mail para redefinir a senha.</p>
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
