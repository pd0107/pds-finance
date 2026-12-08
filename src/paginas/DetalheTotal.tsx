import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMes } from '../componentes/SeletorMes'
import { FormLancamento } from '../componentes/FormLancamento'
import { useDados } from '../dados/DadosProvider'
import { resumoDoMes } from '../dominio/calculos'
import { detalheDoTotal } from '../dominio/detalhe'
import { formatarData, formatarReais, hojeLocal } from '../dominio/dinheiro'
import type { Lancamento } from '../dominio/tipos'

export function DetalheTotal() {
  const { dados, erro } = useDados()
  const [mes] = useMes()
  const [params] = useSearchParams()
  const [editando, setEditando] = useState<Lancamento | null>(null)

  const voltar = new URLSearchParams(params)
  voltar.delete('ver')
  const linkVoltar = `/${voltar.size ? `?${voltar}` : ''}`

  if (erro) return <p className="erro" role="alert">{erro}</p>
  if (!dados) return <p className="sutil">Carregando…</p>

  const d = detalheDoTotal(dados, resumoDoMes(dados, mes, hojeLocal()), params.get('ver') ?? '')

  return (
    <section>
      <Link className="voltar" to={linkVoltar}>
        ‹ Visão geral
      </Link>
      {!d ? (
        <p className="vazio">Nada para mostrar neste mês.</p>
      ) : (
        <>
          <h1>{d.titulo}</h1>
          {d.itens.length === 0 ? (
            <p className="vazio">Nenhum lançamento.</p>
          ) : (
            <ul className="lista">
              {d.itens.map((i) => {
                const l = i.lancamentoId ? dados.lancamentos.find((x) => x.id === i.lancamentoId) : undefined
                const conteudo = (
                  <>
                    <span className="item-texto">
                      <span className="item-titulo">{i.titulo}</span>
                      <span className="item-sub">
                        {i.data ? `${formatarData(i.data)} · ` : ''}
                        {i.sub}
                      </span>
                    </span>
                    <span className="valor">{formatarReais(i.valorCentavos)}</span>
                  </>
                )
                return (
                  <li key={i.chave}>
                    {l ? (
                      <button type="button" className="linha-item" onClick={() => setEditando(l)}>
                        {conteudo}
                      </button>
                    ) : i.faturaId ? (
                      <Link className="linha-item" to={`/cartoes/fatura?${new URLSearchParams({ ...(params.get('mes') ? { mes: params.get('mes')! } : {}), id: i.faturaId })}`}>
                        {conteudo}
                      </Link>
                    ) : (
                      <div className="linha-item">{conteudo}</div>
                    )}
                  </li>
                )
              })}
              <li className="linha-total">
                <span>Total</span>
                <span className="valor">{formatarReais(d.totalCentavos)}</span>
              </li>
            </ul>
          )}
        </>
      )}
      {editando && <FormLancamento lancamento={editando} aoFechar={() => setEditando(null)} />}
    </section>
  )
}
