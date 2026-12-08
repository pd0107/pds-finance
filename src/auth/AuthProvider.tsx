import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'

// O acesso é só por senha. Por baixo, o Supabase usa um usuário fixo (EMAIL_ACESSO)
// que nunca aparece na tela; a senha é a que você definiu para ele.
export const EMAIL_ACESSO = (import.meta.env.VITE_EMAIL_ACESSO as string | undefined) ?? 'acesso@financas.local'

export type EstadoAcesso = 'carregando' | 'bloqueado' | 'liberado'

type ContextoAuth = {
  estado: EstadoAcesso
  sair: () => Promise<void>
}

const Ctx = createContext<ContextoAuth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoAcesso>('carregando')

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, sessao) => {
      setEstado(sessao ? 'liberado' : 'bloqueado')
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const sair = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  return <Ctx.Provider value={{ estado, sair }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}
