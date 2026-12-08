import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SeletorMes, useMes } from '../componentes/SeletorMes'
import { FormCartao, FormFatura, FormVinculoDoPagamento } from '../componentes/FormsCartao'
import { Losangos } from '../componentes/Visual'
import { useDados } from '../dados/DadosProvider'
import { estadoDaFatura } from '../dominio/calculos'
import { cartoesOrdenados, faturaDoMes, pagamentosDisponiveis } from '../dominio/cartoes'
import { formatarData, formatarReais, hojeLocal, nomeDoMes } from '../dominio/dinheiro'
import { SITUACOES } from '../dominio/rotulos'
import type { Cartao, Dados, Mes } from '../dominio/tipos'

type Aberto = { tipo: 'cartao'; cartao?: Cartao } | { tipo: 'fatura'; cartao: Cartao } | { tipo: 'vinculo'; lancamentoId: string } | null

export function Cartoes() {
  const { dados, erro } = useDados()
  const [mes] = useMes()
  const [aberto, setAberto] = useState<Aberto>(null)
  const [verArquivados, setVerArquivados] = useState(false)

  if (erro) return <p className="erro" role="alert">{erro}</p>
  if (!dados) return <p className="sutil">Carregando…</p>

  const { ativos, arquivados } = cartoesOrdenados(dados.cartoes)
  const semFatura = pagamentosDisponiveis(dados)
  const fechar = () => setAberto(null)

  return (
    <section>
      <div className="cabecalho-pagina">
        <h1>Faturas de cartão</h1>
        <button type="button" className="secundario" onClick={() => setAberto({ tipo: 'cartao' })}>
          + Novo cartão
        </button>
      </div>
      <SeletorMes />

      {semFatura.length > 0 && (
        <div className="aviso" role="note">
          <strong>Pagamentos de cartão sem fatura</strong>
          <p className="ajuda">Ficam fora dos gastos até você dizer qual fatura cada um pagou.</p>
          <ul className="lista lista-compacta">
            {semFatura.map((p) => (
              <li key={p.lancamento.id} className="linha-item">
                <span className="item-texto">
                  <span className="item-titulo">{p.lancamento.descricaoOriginal}</span>
                  <span className="item-sub">
                    {formatarData(p.lancamento.data)} · {formatarReais(p.pendenteCentavos)} sem fatura
                  </span>
                </span>
                <button type="button" className="link" onClick={() => setAberto({ tipo: 'vinculo', lancamentoId: p.lancamento.id })}>
                  Vincular
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {ativos.length === 0 ? (
        <p className="vazio">
          Nenhum cartão cadastrado. Cadastre cada cartão de crédito para lançar as faturas: o total de cada fatura entra nos gastos
          do mês de referência.
        </p>
      ) : (
        <ul className="cartoes">
          {ativos.map((c) => (
            <ItemCartao key={c.id} cartao={c} dados={dados} mes={mes} aoEditar={() => setAberto({ tipo: 'cartao', cartao: c })} aoNovaFatura={() => setAberto({ tipo: 'fatura', cartao: c })} />
          ))}
        </ul>
      )}

      {arquivados.length > 0 && (
        <div className="espaco-acima">
          <button type="button" className="link" aria-expanded={verArquivados} onClick={() => setVerArquivados(!verArquivados)}>
            {verArquivados ? '−' : '+'} Cartões arquivados ({arquivados.length})
          </button>
          {verArquivados && (
            <ul className="cartoes">
              {arquivados.map((c) => (
                <ItemCartao key={c.id} cartao={c} dados={dados} mes={mes} aoEditar={() => setAberto({ tipo: 'cartao', cartao: c })} aoNovaFatura={() => setAberto({ tipo: 'fatura', cartao: c })} />
              ))}
            </ul>
          )}
        </div>
      )}

      {aberto?.tipo === 'cartao' && <FormCartao cartao={aberto.cartao} aoFechar={fechar} />}
      {aberto?.tipo === 'fatura' && <FormFatura cartao={aberto.cartao} mes={mes} aoFechar={fechar} />}
      {aberto?.tipo === 'vinculo' && <FormVinculoDoPagamento lancamentoId={aberto.lancamentoId} aoFechar={fechar} aoCriarFatura={fechar} />}
    </section>
  )
}

function ItemCartao(props: { cartao: Cartao; dados: Dados; mes: Mes; aoEditar: () => void; aoNovaFatura: () => void }) {
  const { cartao, dados, mes, aoEditar, aoNovaFatura } = props
  const [params] = useSearchParams()
  const fatura = faturaDoMes(dados, cartao.id, mes)
  const e = fatura ? estadoDaFatura(fatura, dados, hojeLocal()) : null
  const link = () => {
    const p = new URLSearchParams(params)
    p.set('id', fatura!.id)
    return `/cartoes/fatura?${p}`
  }

  return (
    <li className="cartao-item">
      <div className="cartao-topo">
        <span className="cartao-nome">
          <Losangos cheios={[0, 1, 2, 3, 5]} />
          {cartao.apelido}
          {cartao.final && <span className="sutil"> · final {cartao.final}</span>}
        </span>
        <button type="button" className="link" onClick={aoEditar}>
          Editar
        </button>
      </div>
      {e ? (
        <Link className="fatura-resumo" to={link()} aria-label={`Abrir fatura de ${nomeDoMes(mes)} do ${cartao.apelido}`}>
          <span className="fatura-cabeca">
            <span>Fatura de {nomeDoMes(mes)}</span>
            <span className={`selo selo-${e.situacao}`}>{SITUACOES[e.situacao]}</span>
          </span>
          <dl className="ficha">
            <div>
              <dt>Vencimento</dt>
              <dd>{e.fatura.vencimento ? formatarData(e.fatura.vencimento) : '—'}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>{formatarReais(e.fatura.valorTotalCentavos)}</dd>
            </div>
            <div>
              <dt>Pago</dt>
              <dd>{formatarReais(e.pagoCentavos)}</dd>
            </div>
            <div className="ficha-forte">
              <dt>A pagar</dt>
              <dd>{formatarReais(e.saldoAPagarCentavos)}</dd>
            </div>
          </dl>
          <span className="ficha-ver">Ver compras e pagamentos ›</span>
        </Link>
      ) : (
        <div className="fatura-vazia">
          <span className="sutil">Sem fatura em {nomeDoMes(mes)}</span>
          <button type="button" className="secundario botao-pequeno" onClick={aoNovaFatura}>
            + Fatura
          </button>
        </div>
      )}
    </li>
  )
}
