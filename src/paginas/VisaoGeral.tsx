import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FormLancamento } from '../componentes/FormLancamento'
import { SeletorMes, useMes } from '../componentes/SeletorMes'
import { GraficoLinha, type Periodo } from '../componentes/GraficoLinha'
import { Etiqueta, Losangos, Secao } from '../componentes/Visual'
import { useDados } from '../dados/DadosProvider'
import { A_CLASSIFICAR, CRITERIO_DO_MES, resumoDoMes, type ResumoDoMes } from '../dominio/calculos'
import { pagamentosDisponiveis } from '../dominio/cartoes'
import { compararComAnterior, evolucao, medidorDoMes, type Comparacao, type ModoReferencia } from '../dominio/comparacao'
import { detalheDoTotal } from '../dominio/detalhe'
import { formatarData, formatarReais, hojeLocal, nomeDoMes } from '../dominio/dinheiro'
import type { Dados, Lancamento } from '../dominio/tipos'

/** Monta o link para a tela de detalhe preservando o mês escolhido. */
export function useLinkDetalhe() {
  const [params] = useSearchParams()
  return (ver: string) => {
    const p = new URLSearchParams(params)
    p.set('ver', ver)
    return `/detalhe?${p}`
  }
}

/** "+R$ 230,00" / "−R$ 230,00" (sinal tipográfico de menos). */
const comSinal = (v: number) => (v > 0 ? `+${formatarReais(v)}` : v < 0 ? `−${formatarReais(-v)}` : formatarReais(0))

const nomeCurtoMes = (m: string) => nomeDoMes(m).split(' ')[0]

export function VisaoGeral() {
  const { dados, erro } = useDados()
  const [mes, setMes] = useMes()
  const linkDetalhe = useLinkDetalhe()
  const [periodo, setPeriodo] = useState('6m')
  const [params] = useSearchParams()
  const sufixoMes = params.get('mes') ? `?mes=${params.get('mes')}` : ''
  const linkCartoes = `/cartoes${sufixoMes}`

  if (erro) return <p className="erro" role="alert">{erro}</p>
  if (!dados) return <p className="sutil">Carregando…</p>

  const hoje = hojeLocal()
  const r = resumoDoMes(dados, mes, hoje)
  const c = compararComAnterior(dados, mes, hoje)
  const pontos = evolucao(dados, mes, hoje, mesesDoPeriodo(periodo))

  return (
    <div className="pagina">
      <div className="cabecalho-pagina">
        <h1>Visão geral</h1>
        <Link className="botao-capsula" to={`/importar${sufixoMes}`}>
          Importar extrato
        </Link>
      </div>

      {/* Faixa escura: o resumo do mês. O total gasto é o primeiro número da tela. */}
      <section className="faixa-escura" aria-labelledby="titulo-resumo">
        <div className="faixa-topo">
          <Etiqueta escura>Resumo do mês</Etiqueta>
          <SeletorMes />
        </div>
        <h2 id="titulo-resumo" className="faixa-rotulo">
          Total gasto em {nomeCurtoMes(mes)}
        </h2>
        <Link className="total-principal" to={linkDetalhe('gastos')} aria-label={`Total gasto: ${formatarReais(r.gastosCentavos)}. Ver lançamentos`}>
          {formatarReais(r.gastosCentavos)}
        </Link>
        <VariacaoDoTotal c={c} />
        {r.parcial && (
          <p className="faixa-parcial">
            <span className="selo selo-parcial selo-claro">Parcial</span> {r.motivosParcial.join(' · ')}
          </p>
        )}
        <dl className="faixa-numeros">
          <Link to={linkDetalhe('aportes')}>
            <dt>Aportes em investimentos</dt>
            <dd className="valor">{formatarReais(r.aportesCentavos)}</dd>
          </Link>
          <Link to={linkCartoes}>
            <dt>A pagar nos cartões</dt>
            <dd className="valor">{formatarReais(r.aPagarCentavos)}</dd>
          </Link>
          <Link to={linkDetalhe('gastos')}>
            <dt>Itens no total</dt>
            <dd className="valor">{r.porCategoria.reduce((a, f) => a + f.origens.length, 0)}</dd>
          </Link>
        </dl>
      </section>

      <Pendencias r={r} semFatura={pagamentosDisponiveis(dados)} linkDetalhe={linkDetalhe} linkCartoes={linkCartoes} />

      <Secao id="titulo-evolucao" etiqueta="Comparação mensal" titulo="Evolução dos gastos">
        <MedidorGastos dados={dados} mes={mes} hoje={hoje} />
        <GraficoLinha
          pontos={pontos.map((p) => ({
            chave: p.mes,
            rotulo: nomeDoMes(p.mes).slice(0, 3),
            titulo: nomeDoMes(p.mes),
            valorCentavos: p.gastosCentavos,
            semDados: p.semDados,
            parcial: p.parcial,
          }))}
          escolhido={mes}
          periodos={PERIODOS}
          periodo={periodo}
          aoMudarPeriodo={setPeriodo}
          aoAbrir={setMes}
          textoAbrir="Abrir este mês"
          legenda="Passe o dedo ou o mouse sobre a linha para ver cada mês. Ponto vazado: dados parciais ou mês sem dados."
        />
        <Variacoes c={c} linkDetalhe={linkDetalhe} />
      </Secao>

      <Secao id="titulo-categorias" etiqueta="Detalhamento" titulo="Gastos por categoria">
        {r.porCategoria.length === 0 ? (
          <p className="vazio">Nenhum gasto em {nomeDoMes(mes)}. Importe um extrato ou adicione lançamentos em Gastos do dia a dia.</p>
        ) : (
          <Distribuicao r={r} dados={dados} linkDetalhe={linkDetalhe} />
        )}
      </Secao>

      <p className="criterio">
        <Losangos cheios={[4]} /> <strong>Critério:</strong> {CRITERIO_DO_MES}.
      </p>
    </div>
  )
}

function VariacaoDoTotal({ c }: { c: Comparacao }) {
  const anterior = nomeCurtoMes(c.mesAnterior)
  const v = c.variacaoTotalCentavos
  const pct = c.totalAnteriorCentavos > 0 ? Math.round((v / c.totalAnteriorCentavos) * 100) : null
  return (
    <p className="faixa-variacao">
      {v === 0 ? (
        <>= Igual a {anterior}</>
      ) : (
        <>
          <span aria-hidden>{v > 0 ? '▲' : '▼'}</span> <strong className="valor">{formatarReais(Math.abs(v))}</strong> {v > 0 ? 'a mais' : 'a menos'} que {anterior}
          {pct !== null && <span className="faixa-pct"> ({pct > 0 ? '+' : '−'}{Math.abs(pct)}%)</span>}
        </>
      )}
      <span className="faixa-anterior faixa-linha">
        {anterior[0].toUpperCase() + anterior.slice(1)}: <span className="valor">{formatarReais(c.totalAnteriorCentavos)}</span>
        {c.algumParcial && ' · comparação com dados parciais'}
      </span>
    </p>
  )
}

/**
 * Barras horizontais de uma cor, da maior para a menor, com nome e valor escritos.
 * Tocar numa categoria abre, logo abaixo, os lançamentos que a compõem (a soma bate com a barra).
 */
function Distribuicao({ r, dados, linkDetalhe }: { r: ResumoDoMes; dados: Dados; linkDetalhe: (v: string) => string }) {
  const [aberta, setAberta] = useState<string | null>(null)
  const [editando, setEditando] = useState<Lancamento | null>(null)
  const [params] = useSearchParams()
  const maior = Math.max(...r.porCategoria.map((f) => Math.abs(f.valorCentavos)), 1)
  const linkFatura = (id: string) => {
    const p = new URLSearchParams(params)
    p.set('id', id)
    return `/cartoes/fatura?${p}`
  }

  return (
    <>
      <ul className="barras">
        {r.porCategoria.map((f) => {
          const pct = r.gastosCentavos > 0 ? Math.round((f.valorCentavos / r.gastosCentavos) * 100) : 0
          const estaAberta = aberta === f.chave
          const d = estaAberta ? detalheDoTotal(dados, r, `categoria:${f.chave}`) : null
          return (
            <li key={f.chave} className={estaAberta ? 'barra-item aberta' : 'barra-item'}>
              <button type="button" className="barra-linha" aria-expanded={estaAberta} onClick={() => setAberta(estaAberta ? null : f.chave)}>
                <span className="barra-nome">
                  <span className="barra-seta" aria-hidden>
                    ›
                  </span>
                  {f.nome}
                </span>
                <span className="barra-valor">
                  {formatarReais(f.valorCentavos)}
                  <span className="barra-pct"> {pct}%</span>
                </span>
                <span className="barra-trilho" aria-hidden>
                  <span
                    className={f.valorCentavos < 0 ? 'barra-preenchida negativa' : 'barra-preenchida'}
                    style={{ width: `${(Math.abs(f.valorCentavos) / maior) * 100}%` }}
                  />
                </span>
              </button>
              {d && (
                <div className="barra-detalhe">
                  <table className="tabela">
                    <caption className="so-leitor">Lançamentos de {f.nome}</caption>
                    <thead>
                      <tr>
                        <th scope="col">Descrição</th>
                        <th scope="col" className="col-data">Data</th>
                        <th scope="col" className="num">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.itens.map((i) => {
                        const l = i.lancamentoId ? dados.lancamentos.find((x) => x.id === i.lancamentoId) : undefined
                        return (
                          <tr key={i.chave}>
                            <td>
                              {l ? (
                                <button type="button" className="link-tabela" onClick={() => setEditando(l)}>
                                  {i.titulo}
                                </button>
                              ) : i.faturaId ? (
                                <Link className="link-tabela" to={linkFatura(i.faturaId)}>
                                  {i.titulo}
                                </Link>
                              ) : (
                                i.titulo
                              )}
                              <span className="celula-sub">{i.sub.split(' · ').filter((s) => s !== f.nome).join(' · ')}</span>
                            </td>
                            <td className="col-data">{i.data ? formatarData(i.data).slice(0, 5) : '—'}</td>
                            <td className="num">{formatarReais(i.valorCentavos)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row" colSpan={2}>
                          Total · {d.itens.length} {d.itens.length === 1 ? 'item' : 'itens'}
                        </th>
                        <td className="num">{formatarReais(d.totalCentavos)}</td>
                      </tr>
                    </tfoot>
                  </table>
                  <Link className="link" to={linkDetalhe(`categoria:${f.chave}`)}>
                    Abrir em tela cheia ›
                  </Link>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="ajuda">Toque numa categoria para ver os lançamentos. Barra listrada: estornos maiores que os gastos.</p>
      {editando && <FormLancamento lancamento={editando} aoFechar={() => setEditando(null)} />}
    </>
  )
}

/** O que falta para os números do mês ficarem completos e bem distribuídos. */
function Pendencias(props: {
  r: ResumoDoMes
  semFatura: { pendenteCentavos: number }[]
  linkDetalhe: (v: string) => string
  linkCartoes: string
}) {
  const { r, semFatura, linkDetalhe, linkCartoes } = props
  const aClassificar = r.porCategoria.find((f) => f.chave === A_CLASSIFICAR)
  const totalSemFatura = semFatura.reduce((a, p) => a + p.pendenteCentavos, 0)
  if (!aClassificar && !semFatura.length) return null
  return (
    <div className="pendencias" role="note">
      <Etiqueta>Pendências</Etiqueta>
      <ul>
        {semFatura.length > 0 && (
          <li>
            <Losangos cheios={[0, 1, 2]} />
            <span>
              <Link to={linkCartoes}>
                {semFatura.length} {semFatura.length === 1 ? 'pagamento de cartão' : 'pagamentos de cartão'} sem fatura (<span className="valor">{formatarReais(totalSemFatura)}</span>)
              </Link>
              <span className="ajuda"> · fora dos gastos até você dizer qual fatura pagou</span>
            </span>
          </li>
        )}
        {aClassificar && (
          <li>
            <Losangos cheios={[3, 4, 5]} />
            <span>
              <Link to={linkDetalhe(`categoria:${A_CLASSIFICAR}`)}>
                {aClassificar.origens.length} {aClassificar.origens.length === 1 ? 'gasto' : 'gastos'} a classificar (<span className="valor">{formatarReais(aClassificar.valorCentavos)}</span>)
              </Link>
              <span className="ajuda"> · já contam no total, só falta a categoria</span>
            </span>
          </li>
        )}
      </ul>
    </div>
  )
}

function Variacoes({ c, linkDetalhe }: { c: Comparacao; linkDetalhe: (v: string) => string }) {
  if (c.maioresVariacoes.length === 0) return <p className="vazio">Nenhuma categoria mudou em relação a {nomeDoMes(c.mesAnterior)}.</p>
  return (
    <div className="variacoes">
      <h3 className="subtitulo">Maiores variações em relação a {nomeCurtoMes(c.mesAnterior)}</h3>
      <table className="tabela tabela-variacoes">
        <thead>
          <tr>
            <th scope="col">Categoria</th>
            <th scope="col" className="num col-opcional">{nomeCurtoMes(c.mesAnterior)}</th>
            <th scope="col" className="num col-opcional">{nomeCurtoMes(c.mes)}</th>
            <th scope="col" className="num">Variação</th>
          </tr>
        </thead>
        <tbody>
          {c.maioresVariacoes.map((v) => (
            <tr key={v.chave}>
              <td>
                <Link className="link-tabela" to={linkDetalhe(`categoria:${v.chave}`)}>
                  {v.nome}
                </Link>
                <span className="celula-sub so-celular">
                  {formatarReais(v.anteriorCentavos)} → {formatarReais(v.atualCentavos)}
                </span>
              </td>
              <td className="num col-opcional">{formatarReais(v.anteriorCentavos)}</td>
              <td className="num col-opcional">{formatarReais(v.atualCentavos)}</td>
              <td className="num">
                <span aria-hidden>{v.variacaoCentavos > 0 ? '▲ ' : '▼ '}</span>
                {comSinal(v.variacaoCentavos)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const TRACOS = 48

/**
 * Medidor em traços: gastos do mês contra uma referência (mês anterior ou média de 3 meses).
 * A escala é o maior dos dois valores; uma marca mostra onde fica a referência.
 * Traços além da marca (em vermelho fosco) = quanto passou da referência. Diferença sempre escrita em texto (não só cor).
 */
function MedidorGastos({ dados, mes, hoje }: { dados: Dados; mes: string; hoje: string }) {
  const [modo, setModo] = useState<ModoReferencia>('anterior')
  const m = medidorDoMes(dados, mes, hoje, modo)
  const cheios = Math.round(m.preenchido * TRACOS)
  const marca = m.marcaReferencia === null ? null : Math.min(Math.max(Math.round(m.marcaReferencia * TRACOS), 1), TRACOS)
  const nomeRef =
    m.mesesReferencia.length === 0
      ? null
      : modo === 'anterior'
        ? nomeCurtoMes(m.mesesReferencia[0])
        : m.mesesReferencia.length === 1
          ? `média de ${nomeCurtoMes(m.mesesReferencia[0])}`
          : `média de ${m.mesesReferencia.length} meses`
  const d = m.diferencaCentavos

  return (
    <div className="medidor">
      <div className="medidor-topo">
        <div>
          <h3 className="medidor-titulo">Gastos × {modo === 'anterior' ? 'mês anterior' : 'média recente'}</h3>
          <p className="medidor-sub">
            {nomeDoMes(mes)[0].toUpperCase() + nomeDoMes(mes).slice(1)} comparado {modo === 'anterior' ? 'ao mês anterior' : 'à média dos 3 meses anteriores'}.
          </p>
        </div>
        <select className="medidor-modo" aria-label="Comparar com" value={modo} onChange={(e) => setModo(e.target.value as ModoReferencia)}>
          <option value="anterior">Mês anterior</option>
          <option value="media3">Média de 3 meses</option>
        </select>
      </div>

      <div className="medidor-numeros">
        <span className="medidor-valor">{formatarReais(m.atualCentavos)}</span>
        {m.referenciaCentavos !== null && <span className="medidor-ref">/ {formatarReais(m.referenciaCentavos)}</span>}
        {d !== null && m.variacaoPct !== null && (
          <span className="medidor-variacao">
            <span aria-hidden>{d > 0 ? '▲' : d < 0 ? '▼' : '='}</span> <strong>{Math.abs(m.variacaoPct)}%</strong>{' '}
            {d > 0 ? 'a mais' : d < 0 ? 'a menos' : 'igual'} que {nomeRef}
          </span>
        )}
      </div>

      {m.referenciaCentavos === null ? (
        <p className="ajuda">Ainda não há mês anterior com dados para comparar.</p>
      ) : (
        <>
          <div
            className="medidor-tracos"
            role="img"
            aria-label={`${formatarReais(m.atualCentavos)} em ${nomeDoMes(mes)}, contra ${formatarReais(m.referenciaCentavos)} (${nomeRef}).`}
          >
            {Array.from({ length: TRACOS }, (_, i) => {
              const n = i + 1
              const classe = n <= cheios ? (marca !== null && n > marca ? 'traco excedente' : 'traco cheio') : 'traco'
              return <span key={i} className={n === marca ? `${classe} na-referencia` : classe} />
            })}
          </div>
          <div className="medidor-legenda" aria-hidden>
            {/* Marca perto do começo: o nome vai para a direita dela e o "R$ 0" sai, para não se sobreporem. */}
            {(marca === null || marca / TRACOS >= 0.3) && <span>R$ 0</span>}
            {marca !== null && (
              <span
                className={marca / TRACOS < 0.3 ? 'medidor-legenda-ref no-inicio' : 'medidor-legenda-ref'}
                style={{ left: `${((marca - 1) / (TRACOS - 1)) * 100}%` }}
              >
                {nomeRef}
              </span>
            )}
          </div>
          <p className="ajuda medidor-nota">
            {d !== null && d > 0 && `${formatarReais(d)} acima de ${nomeRef}: traços depois da marca, em vermelho. `}
            {d !== null && d < 0 && `Faltam ${formatarReais(-d)} para chegar ao valor de ${nomeRef}. `}
            {m.algumParcial && 'Há mês com dados parciais: a comparação pode mudar.'}
          </p>
        </>
      )}
    </div>
  )
}

const PERIODOS: Periodo[] = [
  { chave: '3m', rotulo: '3M', titulo: 'Últimos 3 meses' },
  { chave: '6m', rotulo: '6M', titulo: 'Últimos 6 meses' },
  { chave: '1a', rotulo: '1A', titulo: 'Últimos 12 meses' },
]

/** Quantos meses (terminando no mês aberto) cada período mostra. */
function mesesDoPeriodo(periodo: string): number {
  if (periodo === '3m') return 3
  if (periodo === '1a') return 12
  return 6
}
