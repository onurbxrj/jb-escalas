import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && key)

// Somente a chave pública (anon/publishable) é usada no navegador. Nunca a service_role.
export const supabase = createClient<Database>(url ?? 'http://localhost:54321', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
})

/** Converte erros técnicos do banco em mensagens em português. */
export function friendlyError(error: unknown): string {
  const msg = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error)
  if (/Cannot coerce the result to a single JSON object|PGRST116/i.test(msg)) return 'Registro não encontrado, ou você não tem permissão para acessá-lo.'
  if (/duplicate key|unique constraint/i.test(msg)) return 'Já existe um registro com estes dados.'
  if (/row-level security|permission denied/i.test(msg)) return 'Você não tem permissão para esta ação.'
  if (/violates foreign key/i.test(msg)) return 'Este registro está vinculado a outros dados e não pode ser removido.'
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Não foi possível conectar ao servidor. Verifique a conexão.'
  return msg
}
