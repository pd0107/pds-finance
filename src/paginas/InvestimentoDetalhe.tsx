import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FormLancamento } from '../componentes/FormLancamento'
import { useMes } from '../componentes/SeletorMes'
import { useDados } from '../dados/DadosProvider'
import { resumoInvestimentos } from '../dominio/calculos'
import { formatarData, formatarReais, mesDe, nomeDoMes } from '../dominio/dinheiro'
import type { Lancamento } from '../dominio/tipos'
import { FormInvestimento } from './Investimentos'

export function InvestimentoDetalhe() {
  const { dados, erro } = useDados()
  const [params] = useSearchParams()
  const [mes] = useMes()
  const [editandoCategoria, setEditandoCategoria] = useState(false)
  const [editando, setEditando] = useState<Lancamento | null>(null)

  const voltar = new URLSearchParams(params)
  voltar.delete('id')
  const linkVoltar = `/investimentos${voltar.size ? `?${voltar}` : ''}`

  if (erro) return <p className="erro" role="alert">{erro}</p>
  if (!dados) return <p className="sutil">Carregando…</p>

  const r = resumoInvestimentos(dados, mes).find((x) => x.categoria.id === params.get('id'))
  if (!r)
    return (
      <section>
        <Link className="voltar" to={linkVoltar}>‹ Investimentos</Link>
        <p className="vazio">Categoria não encontrada.</p>
      </section>
    )

  const c = r.categoria
  const movimentos = dados.lancamentos
    .filter((l) => l.categoriaInvestimentoId === c.id && (l.tipo === 'aporte' || l.tipo === 'retirada') && mesDe(l.data) <= mes)
    .sort((a, b) => b.data.localeCompare(a.data))
  const maior = Math.max(...r.porMes.map((m) => Math.max(m.aportesCentavos, m.retiradasCentavos)), 1)
  const parcela = c.indicador === 'total_pago'

  return (
    <section>
      <Link className="voltar" to={linkVoltar}>‹ Investimentos</Link>
      <div className="cabecalho-pagina">
        <h1>
          {c.nome}
          {c.arquivadaEm && <span className="selo selo-titulo">Arquivada</span>}
        </h1>
        <button type="button" className="secundario" onClick={() => setEditandoCategoria(true)}>
          Editar
        </button>
      </div>
      <p className="sutil">Acumulado até {nomeDoMes(mes)}</p>

      <div className="indicadores">
        <div className="indicador">
          <span className="indicador-rotulo">{r.rotuloIndicador}</span>
          <span className="indicador-valor">{formatarReais(r.indicadorCentavos)}</span>
          <span className="indicador-sub">
            {parcela
              ? `${r.quantidadeAportes} ${r.quantidadeAportes === 1 ? 'parcela paga' : 'parcelas pagas'}`
              : `Aportes ${formatarReais(r.aportesCentavos)} − retiradas ${formatarReais(r.retiradasCentavos)}`}
          </span>
        </div>
      </div>
      <p className="ajuda">
        {parcela
          ? 'Soma do que você já pagou. Não é o valor de mercado nem a carta de crédito.'
          : 'Quanto você colocou menos o que tirou. Não inclui rendimentos: é o dinheiro que saiu da sua conta, não o saldo da aplicação.'}
      </p>

      {r.porMes.length > 0 && (
        <>
          <h2 className="titulo-secao espaco-acima">Mês a mês</h2>
          <ul className="barras">
            {[...r.porMes].reverse().map((m) => (
              <li key={m.mes} className="barra-linha">
                <span className="barra-nome nome-mes-lista">{nomeDoMes(m.mes)}</span>
                <span className="barra-valor">
                  {formatarReais(m.aportesCentavos)}
                  {m.retiradasCentavos > 0 && <span className="sutil"> · retirada {formatarReais(m.retiradasCentavos)}</span>}
                </span>
                <span className="barra-trilho" aria-hidden>
                  <span className="barra-preenchida" style={{ width: `${(m.aportesCentavos / maior) * 100}%` }} />
                </span>
                {m.retiradasCentavos > 0 && (
                  <span className="barra-trilho" aria-hidden>
                    <span className="barra-preenchida negativa" style={{ width: `${(m.retiradasCentavos / maior) * 100}%` }} />
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="ajuda">Barra cheia: aportes. Barra listrada: retiradas.</p>
        </>
      )}

      <h2 className="titulo-secao espaco-acima">{parcela ? 'Parcelas' : 'Aportes e retiradas'}</h2>
      {movimentos.length === 0 ? (
        <p className="vazio">Nenhum lançamento até {nomeDoMes(mes)}.</p>
      ) : (
        <ul className="lista">
          {movimentos.map((l) => (
            <li key={l.id}>
              <button type="button" className="linha-item" onClick={() => setEditando(l)}>
                <span className="item-texto">
                  <span className="item-titulo">{l.descricaoOriginal}</span>
                  <span className="item-sub">
                    {formatarData(l.data)} · {l.tipo === 'aporte' ? (parcela ? 'Parcela' : 'Aporte') : 'Retirada'}
                  </span>
                </span>
                <span className="valor">{l.tipo === 'retirada' ? `−${formatarReais(l.valorCentavos)}` : formatarReais(-l.valorCentavos)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {editandoCategoria && <FormInvestimento categoria={c} aoFechar={() => setEditandoCategoria(false)} />}
      {editando && <FormLancamento lancamento={editando} aoFechar={() => setEditando(null)} />}
    </section>
  )
}
