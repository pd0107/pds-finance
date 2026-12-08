// Mesma "cara" de src/lib/supabase.ts. No build de demonstração o Vite usa este arquivo no lugar dele.
import { criarBancoDemo } from './bancoDemo.ts'

export const supabaseConfigurado = true
export const supabase = criarBancoDemo(window.localStorage, () => window.location.assign('/'))
