import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FormCompra, FormFatura, FormVinculoDaFatura } from '../componentes/FormsCartao'
import { useDados } from '../dados/DadosProvider'
import { desvincularPagamento } from '../dados/repositorio'
import { estadoDaFatura } from '../dominio/calculos'
import { formatarData, formatarReais, hojeLocal, nomeDoMes } from '../dominio/dinheiro'
import { SITUACOES } from '../dominio/rotulos'
import type { CompraCartao } from '../dominio/tipos'
import { mensagemDeErro } from '../lib/erros'

type Aberto = { tipo: 'fatura' } | { tipo: 'compra'; compra?: CompraCartao } | { tipo: 'vinculo' } | null

export function Fatura() {
  const { dados, erro, recarregar } = useDados()
  const [params] = useSearchParams()
  const [aberto, setAberto] = useState<Aberto>(null)
  const [erroAcao, setErroAcao] = useState('')

  const voltar = new URLSearchParams(params)
  voltar.delete('id')
  const linkVoltar = `/cartoes${voltar.size ? `?${voltar}` : ''}`

  if (erro) return <p className="erro" role="alert">{erro}</p>
  if (!dados) return <p className="sutil">Carregando…</p>

  const fatura = dados.faturas.find((f) => f.id === params.get('id'))
  const cartao = fatura && dados.cartoes.find((c) => c.id === fatura.cartaoId)
  if (!fatura || !cartao)
    return (
      <section>
        <Link className="voltar" to={linkVoltar}>‹ Faturas de cartão</Link>
        <p className="vazio">Fatura não encontrada.</p>
      </section>
    )

  const e = estadoDaFatura(fatura, dados, hojeLocal())
  const compras = dados.compras.filter((c) => c.faturaId === fatura.id).sort((a, b) => b.data.localeCompare(a.data))
  const vinculos = dados.pagamentos
    .filter((p) => p.faturaId === fatura.id)
    .map((p) => ({ p, l: dados.lancamentos.find((l) => l.id === p.lancamentoId)! }))
    .sort((a, b) => a.l.data.localeCompare(b.l.data))
  const nomeCategoria = (id?: string | null) => dados.categorias.find((c) => c.id === id)?.nome ?? (id ? 'Categoria removida' : 'A classificar')

  async function desfazer(id: string) {
    setErroAcao('')
    try {
      await desvincularPagamento(id)
      await recarregar()
    } catch (err) {
      setErroAcao(mensagemDeErro(err))
    }
  }

  return (
    <section>
      <Link className="voltar" to={linkVoltar}>‹ Faturas de cartão</Link>
      <div className="cabecalho-pagina">
        <h1>
          {cartao.apelido} · <span className="nome-mes-inline">{nomeDoMes(fatura.mesReferencia)}</span>
        </h1>
        <button type="button" className="secundario" onClick={() => setAberto({ tipo: 'fatura' })}>
          Editar fatura
        </button>
      </div>
      <dl className="ficha ficha-fatura">
        <div>
          <dt>Cartão</dt>
          <dd>{cartao.apelido}{cartao.final ? ` · final ${cartao.final}` : ''}</dd>
        </div>
        <div>
          <dt>Mês de referência</dt>
          <dd className="nome-mes-lista">{nomeDoMes(fatura.mesReferencia)}</dd>
        </div>
        <div>
          <dt>Vencimento</dt>
          <dd>{fatura.vencimento ? formatarData(fatura.vencimento) : 'Não informado'}</dd>
        </div>
        <div>
          <dt>Situação</dt>
          <dd>
            <span className={`selo selo-${e.situacao}`}>{SITUACOES[e.situacao]}</span>
          </dd>
        </div>
      </dl>

      <div className="indicadores indicadores-compactos">
        <div className="indicador">
          <span className="indicador-rotulo">Total da fatura</span>
          <span className="indicador-valor">{formatarReais(fatura.valorTotalCentavos)}</span>
          <span className="indicador-sub">Entra nos gastos de {nomeDoMes(fatura.mesReferencia)}</span>
        </div>
        <div className="indicador">
          <span className="indicador-rotulo">Pago</span>
          <span className="indicador-valor">{formatarReais(e.pagoCentavos)}</span>
          <span className="indicador-sub">
            {e.excedenteCentavos > 0 ? `${formatarReais(e.excedenteCentavos)} a mais que o total` : `${vinculos.length} ${vinculos.length === 1 ? 'pagamento' : 'pagamentos'}`}
          </span>
        </div>
        <div className="indicador">
          <span className="indicador-rotulo">Saldo a pagar</span>
          <span className="indicador-valor">{formatarReais(e.saldoAPagarCentavos)}</span>
          <span className="indicador-sub">{SITUACOES[e.situacao]}</span>
        </div>
      </div>

      <div className="cabecalho-secao">
        <h2 className="titulo-secao">Pagamentos</h2>
        <button type="button" className="link" onClick={() => setAberto({ tipo: 'vinculo' })}>
          + Vincular pagamento
        </button>
      </div>
      {erroAcao && <p className="erro" role="alert">{erroAcao}</p>}
      {vinculos.length === 0 ? (
        <p className="vazio">Nenhum pagamento vinculado. Vincule o pagamento do extrato que quitou esta fatura.</p>
      ) : (
        <ul className="lista">
          {vinculos.map(({ p, l }) => (
            <li key={p.id} className="linha-item">
              <span className="item-texto">
                <span className="item-titulo">{l.descricaoOriginal}</span>
                <span className="item-sub">
                  {formatarData(l.data)}
                  {p.valorCentavos !== -l.valorCentavos && ` · parte de ${formatarReais(-l.valorCentavos)}`}
                </span>
              </span>
              <span className="lado-direito">
                <span className="valor">{formatarReais(p.valorCentavos)}</span>
                <button type="button" className="link" onClick={() => void desfazer(p.id!)} aria-label={`Desfazer vínculo de ${l.descricaoOriginal}`}>
                  Desfazer
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="cabecalho-secao espaco-acima">
        <h2 className="titulo-secao">Compras</h2>
        <button type="button" className="link" onClick={() => setAberto({ tipo: 'compra' })}>
          + Adicionar compra
        </button>
      </div>
      <p className="ajuda">
        Detalhadas {formatarReais(e.identificadoCentavos)} de {formatarReais(fatura.valorTotalCentavos)}
        {e.semDetalhamentoCentavos > 0 && ` · ${formatarReais(e.semDetalhamentoCentavos)} aparecem como "Cartão sem detalhamento"`}.
        As compras só mudam a distribuição por categoria; o total do mês continua o da fatura.
      </p>
      {e.comprasExcedemTotal && (
        <div className="aviso" role="note">
          <strong>As compras somam mais que o total da fatura</strong>
          <p className="ajuda">
            Diferença de {formatarReais(-e.semDetalhamentoCentavos)}. Confira o total da fatura ou se alguma compra pertence a outro mês.
          </p>
        </div>
      )}
      {compras.length > 0 && (
        <ul className="lista">
          {compras.map((c) => (
            <li key={c.id}>
              <button type="button" className="linha-item" onClick={() => setAberto({ tipo: 'compra', compra: c })}>
                <span className="item-texto">
                  <span className="item-titulo">{c.descricao}</span>
                  <span className="item-sub">
                    {formatarData(c.data)} · {c.valorCentavos < 0 ? 'Estorno · ' : ''}
                    {nomeCategoria(c.categoriaId)}
                  </span>
                </span>
                <span className="valor">{c.valorCentavos < 0 ? `−${formatarReais(-c.valorCentavos)}` : formatarReais(c.valorCentavos)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {aberto?.tipo === 'fatura' && <FormFatura cartao={cartao} mes={fatura.mesReferencia} fatura={fatura} aoFechar={() => setAberto(null)} />}
      {aberto?.tipo === 'compra' && <FormCompra fatura={fatura} compra={aberto.compra} aoFechar={() => setAberto(null)} />}
      {aberto?.tipo === 'vinculo' && <FormVinculoDaFatura fatura={fatura} aoFechar={() => setAberto(null)} />}
    </section>
  )
}
