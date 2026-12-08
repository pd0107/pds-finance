import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { mensagemDeErro } from '../lib/erros'
import { useDados } from '../dados/DadosProvider'
import { useAuth } from '../auth/AuthProvider'
import { DEMO } from '../demo/modo'
import { AjustesClassificacao } from '../componentes/AjustesClassificacao'
import { Backup, Instalacao } from '../componentes/BackupEInstalacao'

type Categoria = { id: string; nome: string; arquivada_em: string | null }

export function Categorias() {
  const { recarregar } = useDados()
  const { sair } = useAuth()
  const [lista, setLista] = useState<Categoria[] | null>(null)
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase
      .from('categoria')
      .select('id, nome, arquivada_em')
      .is('arquivada_em', null)
      .order('nome')
    if (error) setErro(mensagemDeErro(error))
    else setLista(data)
  }, [])

  useEffect(() => {
    void carregar()
    // Ao voltar para o app (trocar de aba ou desbloquear o celular), busca de novo.
    const aoVoltar = () => document.visibilityState === 'visible' && void carregar()
    document.addEventListener('visibilitychange', aoVoltar)
    return () => document.removeEventListener('visibilitychange', aoVoltar)
  }, [carregar])

  async function adicionar(e: FormEvent) {
    e.preventDefault()
    const limpo = nome.trim()
    if (!limpo) return
    setErro('')
    setSalvando(true)
    const { error } = await supabase.from('categoria').insert({ nome: limpo })
    setSalvando(false)
    if (error) return setErro(mensagemDeErro(error))
    setNome('')
    void carregar()
    void recarregar()
  }

  return (
    <section>
      <h1>Ajustes</h1>
      <h2 className="titulo-secao">Categorias de gasto</h2>
      <form className="linha-form" onSubmit={adicionar}>
        <input
          aria-label="Nome da nova categoria"
          placeholder="Ex.: Mercado"
          maxLength={60}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
        <button type="submit" disabled={salvando || !nome.trim()}>
          Adicionar
        </button>
      </form>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {lista === null ? (
        <p className="sutil">Carregando…</p>
      ) : lista.length === 0 ? (
        <p className="sutil">Nenhuma categoria ainda. Crie a primeira acima.</p>
      ) : (
        <ul className="lista">
          {lista.map((c) => (
            <li key={c.id}>{c.nome}</li>
          ))}
        </ul>
      )}
      <AjustesClassificacao />
      <Backup />
      <Instalacao />
      <h2 className="titulo-secao espaco-acima">{DEMO ? 'Demonstração' : 'Acesso'}</h2>
      <button type="button" className="secundario" onClick={sair}>
        {DEMO ? 'Voltar aos dados de exemplo' : 'Sair deste aparelho'}
      </button>
    </section>
  )
}
