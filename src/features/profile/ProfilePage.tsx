import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound, UserRound } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useAuth } from '@/app/auth'
import { Button, Card, Field, Input, PageHeader, useToast } from '@/components/ui'
import { friendlyError, supabase } from '@/lib/supabase'

const nameSchema = z.object({ full_name: z.string().trim().min(2, 'Informe ao menos 2 letras.').max(80, 'Use até 80 caracteres.') })

const passwordSchema = z
  .object({
    password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
    confirm: z.string().min(1, 'Repita a nova senha.'),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'As senhas não conferem.' })

/** Dados da própria conta: nome (no perfil) e senha (no Auth). Perfil e lojas só o administrador altera. */
export function ProfilePage() {
  const { profile, session, isAdmin, refreshProfile } = useAuth()
  const toast = useToast()
  const nameForm = useForm({ resolver: zodResolver(nameSchema), values: { full_name: profile?.full_name ?? '' } })
  const passForm = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { password: '', confirm: '' } })

  return (
    <div className="space-y-4">
      <PageHeader icon={UserRound} title="Meu perfil" subtitle="Seu nome e sua senha de acesso." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-1 text-heading font-semibold">Dados</h2>
          <p className="mb-4 text-body text-muted-strong">O nome aparece no topo do app e em quem criou ou aprovou cada escala.</p>
          <form
            noValidate
            className="space-y-3"
            onSubmit={nameForm.handleSubmit(async ({ full_name }) => {
              const { error } = await supabase.rpc('update_my_profile', { p_full_name: full_name })
              if (error) return toast.error('Não foi possível salvar', friendlyError(error))
              await refreshProfile()
              nameForm.reset({ full_name: full_name.trim() })
              toast.success('Nome atualizado')
            })}
          >
            <Field label="Nome" required error={nameForm.formState.errors.full_name?.message}>
              {(id) => <Input id={id} autoComplete="name" {...nameForm.register('full_name')} />}
            </Field>
            <Field label="E-mail" hint="O e-mail de acesso é alterado por um administrador no Supabase.">
              {(id) => <Input id={id} value={session?.user.email ?? ''} readOnly />}
            </Field>
            <Field label="Perfil de acesso" hint="Definido por um administrador em Configurações → Usuários.">
              {(id) => <Input id={id} value={isAdmin ? 'Administrador' : 'Gestor de loja'} readOnly />}
            </Field>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={!nameForm.formState.isDirty} loading={nameForm.formState.isSubmitting}>Salvar nome</Button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 className="mb-1 flex items-center gap-2 text-heading font-semibold"><KeyRound className="size-5" aria-hidden /> Senha</h2>
          <p className="mb-4 text-body text-muted-strong">Use pelo menos 8 caracteres. Você continua conectado neste aparelho.</p>
          <form
            noValidate
            className="space-y-3"
            onSubmit={passForm.handleSubmit(async ({ password }) => {
              const { error } = await supabase.auth.updateUser({ password })
              if (error) {
                const msg = /different from the old/i.test(error.message) ? 'A nova senha precisa ser diferente da atual.' : /weak|at least/i.test(error.message) ? 'Senha fraca: use uma senha mais longa, com letras e números.' : friendlyError(error)
                return toast.error('Não foi possível trocar a senha', msg)
              }
              passForm.reset()
              toast.success('Senha alterada')
            })}
          >
            <Field label="Nova senha" required error={passForm.formState.errors.password?.message}>
              {(id) => <Input id={id} type="password" autoComplete="new-password" {...passForm.register('password')} />}
            </Field>
            <Field label="Confirmar nova senha" required error={passForm.formState.errors.confirm?.message}>
              {(id) => <Input id={id} type="password" autoComplete="new-password" {...passForm.register('confirm')} />}
            </Field>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" loading={passForm.formState.isSubmitting}>Trocar senha</Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  )
}
