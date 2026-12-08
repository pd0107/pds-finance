import { useState, type FormEvent } from 'react'
import { useDados } from '../dados/DadosProvider'
import { criarFavorecido, excluirFavorecido, excluirRegra } from '../dados/repositorio'
import { chaveDaDescricao } from '../dominio/classificacao'
import { TIPOS } from '../dominio/rotulos'
import type { Favorecido } from '../dominio/tipos'
import { mensagemDeErro } from '../lib/erros'

/** Ajustes da classificação automática: minhas contas/investimentos e regras "aplicar a futuros". */
export function AjustesClassificacao() {
  const { dados, recarregar } = useDados()
  const [nome, setNome] = useState('')
  const [papel, setPapel] = useState<Favorecido['papel']>('minha_conta')
  const [erro, setErro] = useState('')

  if (!dados) return null
  const favorecidos = dados.favorecidos.filter((f) => f.papel !== 'comum').sort((a, b) => a.nome.localeCompare(b.nome))
  const regras = [...dados.regras].sort((a, b) => a.padraoDescricao.localeCompare(b.padraoDescricao))
  const nomeCategoria = (id?: string | null) => dados.categorias.find((c) => c.id === id)?.nome
  const nomeInvestimento = (id?: string | null) => dados.categoriasInvestimento.find((c) => c.id === id)?.nome

  async function executar(acao: () => Promise<unknown>) {
    setErro('')
    try {
      await acao()
      await recarregar()
    } catch (e) {
      setErro(mensagemDeErro(e))
    }
  }

  function adicionar(e: FormEvent) {
    e.preventDefault()
    const limpo = chaveDaDescricao(nome)
    if (!limpo) return setErro('Informe o nome como aparece no extrato, por exemplo "FULANO DE TAL".')
    void executar(async () => {
      await criarFavorecido(limpo, papel)
      setNome('')
    })
  }

  return (
    <>
      <h2 className="titulo-secao espaco-acima">Minhas contas e investimentos</h2>
      <p className="ajuda">
        Nomes que aparecem nas descrições do extrato. Pix ou TED para uma conta sua vira <strong>transferência própria</strong> (fora dos
        gastos); para um investimento vira <strong>aporte</strong> ou <strong>retirada</strong>.
      </p>
      <form className="linha-form linha-form-larga" onSubmit={adicionar}>
        <input aria-label="Nome como aparece no extrato" placeholder="Ex.: SEU NOME COMPLETO" maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
        <select aria-label="O que é" value={papel} onChange={(e) => setPapel(e.target.value as Favorecido['papel'])}>
          <option value="minha_conta">Conta minha</option>
          <option value="investimento">Investimento</option>
        </select>
        <button type="submit" disabled={!nome.trim()}>
          Adicionar
        </button>
      </form>
      {favorecidos.length > 0 && (
        <ul className="lista">
          {favorecidos.map((f) => (
            <li key={f.id} className="linha-item">
              <span className="item-texto">
                <span className="item-titulo">{f.nome}</span>
                <span className="item-sub">{f.papel === 'minha_conta' ? 'Conta minha → transferência própria' : 'Investimento → aporte ou retirada'}</span>
              </span>
              <button type="button" className="link" onClick={() => void executar(() => excluirFavorecido(f.id))} aria-label={`Remover ${f.nome}`}>
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2 className="titulo-secao espaco-acima">Regras de classificação</h2>
      <p className="ajuda">Criadas ao marcar "Aplicar a futuros" na revisão de uma importação ou ao editar um lançamento. Valem para as próximas importações.</p>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {regras.length === 0 ? (
        <p className="vazio">Nenhuma regra ainda.</p>
      ) : (
        <ul className="lista">
          {regras.map((r) => (
            <li key={r.id} className="linha-item">
              <span className="item-texto">
                <span className="item-titulo">{r.padraoDescricao}</span>
                <span className="item-sub">
                  {[r.tipo ? TIPOS[r.tipo].rotulo : null, nomeCategoria(r.categoriaId), nomeInvestimento(r.categoriaInvestimentoId)].filter(Boolean).join(' · ')}
                </span>
              </span>
              <button type="button" className="link" onClick={() => void executar(() => excluirRegra(r.id))} aria-label={`Apagar regra ${r.padraoDescricao}`}>
                Apagar
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
