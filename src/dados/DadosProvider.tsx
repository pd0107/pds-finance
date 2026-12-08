import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Dados } from '../dominio/tipos'
import { carregarDados } from './repositorio'
import { mensagemDeErro } from '../lib/erros'

type ContextoDados = {
  dados: Dados | null
  erro: string
  recarregar: () => Promise<void>
}

const Ctx = createContext<ContextoDados | null>(null)

export function DadosProvider({ children }: { children: ReactNode }) {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState('')

  const recarregar = useCallback(async () => {
    try {
      setDados(await carregarDados())
      setErro('')
    } catch (e) {
      setErro(mensagemDeErro(e))
    }
  }, [])

  useEffect(() => {
    void recarregar()
    // Ao voltar para o app (outra aba, celular desbloqueado), busca o que mudou no outro aparelho.
    const aoVoltar = () => document.visibilityState === 'visible' && void recarregar()
    document.addEventListener('visibilitychange', aoVoltar)
    return () => document.removeEventListener('visibilitychange', aoVoltar)
  }, [recarregar])

  return <Ctx.Provider value={{ dados, erro, recarregar }}>{children}</Ctx.Provider>
}

export function useDados() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useDados fora do DadosProvider')
  return c
}
