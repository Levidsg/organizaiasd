import { createClient } from "@supabase/supabase-js"

/**
 * Cliente com a chave de serviço (só no servidor). Usado para a tabela de
 * assinaturas de push, que fica fechada para o público (RLS sem políticas).
 * Retorna null se SUPABASE_SERVICE_ROLE_KEY não estiver configurada.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
