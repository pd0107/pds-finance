import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const chavePublica = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigurado = Boolean(url && chavePublica)

// Sem configuração o app mostra uma tela explicando o que falta; o cliente
// é criado mesmo assim só para manter o tipo simples.
export const supabase = createClient(url ?? 'http://localhost', chavePublica ?? 'sem-chave', {
  auth: { persistSession: true, autoRefreshToken: true },
})
