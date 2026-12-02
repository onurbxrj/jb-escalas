// Cria um usuário (somente administrador ativo). A chave secreta fica no servidor, nunca no navegador.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (status: number, error: string) => reply(status, { error })

/** Chave nova (JSON por nome) ou, se não houver, a antiga. */
const key = (current: string, legacy: string): string => {
  const raw = Deno.env.get(current)
  return (raw && (JSON.parse(raw) as Record<string, string>)['default']) || Deno.env.get(legacy) || ''
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail(405, 'Método não permitido.')

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const authorization = req.headers.get('Authorization') ?? ''
  const opts = { auth: { persistSession: false, autoRefreshToken: false } }
  // cliente com a sessão de quem chamou: as regras do banco (RLS) decidem o que pode
  const caller = createClient(url, key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { ...opts, global: { headers: { Authorization: authorization } } })
  const { data: me } = await caller.auth.getUser(authorization.replace(/^Bearer\s+/i, ''))
  if (!me?.user) return fail(401, 'Entre no sistema para continuar.')
  const { data: isAdmin, error: adminError } = await caller.rpc('is_admin')
  if (adminError || isAdmin !== true) return fail(403, 'Somente administradores podem criar usuários.')

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail(400, 'Dados inválidos.')
  }
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const fullName = typeof body?.full_name === 'string' ? body.full_name.trim() : ''
  const role = body?.role
  const stores = body?.store_ids ?? []
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'Informe um e-mail válido.')
  if (password.length < 10) return fail(400, 'A senha precisa ter ao menos 10 caracteres.')
  if (!fullName) return fail(400, 'Informe o nome.')
  if (role !== 'admin' && role !== 'manager') return fail(400, 'Perfil inválido.')
  if (!Array.isArray(stores) || !stores.every((s) => typeof s === 'string' && UUID.test(s))) return fail(400, 'Lojas inválidas.')

  const server = createClient(url, key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), opts)
  const { data: created, error } = await server.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } })
  if (error || !created.user) {
    if (error?.code === 'email_exists') return fail(409, 'Já existe um usuário com este e-mail.')
    if (error?.code === 'weak_password') return fail(400, 'Senha fraca: use uma senha mais longa, com letras e números.')
    console.error('createUser', error?.code, error?.status)
    return fail(500, 'Não foi possível criar o usuário.')
  }

  // perfil e lojas com a sessão do administrador; se algo falhar, desfaz a criação
  const id = created.user.id
  let problem: string | null = null
  if (role === 'admin') {
    const { data, error: e } = await caller.from('profiles').update({ role }).eq('id', id).select('id')
    if (e || !data?.length) problem = 'Não foi possível definir o perfil.'
  }
  if (!problem && role === 'manager' && stores.length > 0) {
    const { error: e } = await caller.rpc('set_user_store_access', { p_user: id, p_stores: [...new Set(stores)] })
    if (e) problem = 'Não foi possível liberar as lojas escolhidas.'
  }
  if (problem) {
    const { error: undo } = await server.auth.admin.deleteUser(id)
    if (undo) console.error('deleteUser', undo.code, undo.status)
    return fail(400, undo ? `${problem} O usuário foi criado: ajuste o acesso na lista.` : problem)
  }
  return reply(200, { id })
})
