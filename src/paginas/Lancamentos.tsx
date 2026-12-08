import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SeletorMes, useMes } from '../componentes/SeletorMes'
import { FormLancamento } from '../componentes/FormLancamento'
import { FormRecorrencia, FormVincularRecorrencia } from '../componentes/FormsRecorrencia'
import { useDados } from '../dados/DadosProvider'
import { vincularRecorrencia } from '../dados/repositorio'
import { A_CLASSIFICAR, SEM_DETALHAMENTO } from '../dominio/calculos'
import { formatarData, formatarReais, hojeLocal, mesDe, nomeDoMes } from '../dominio/dinheiro'
import { FILTROS_PADRAO, filtrar, itensDoMes, totais, type Filtros, type ItemDoDia } from '../dominio/gastosDoDia'
import { descricaoDoMeio, estadoDasRecorrencias, resumoRecorrencias, SITUACOES_RECORRENCIA, textoPrevisto } from '../dominio/recorrencias'
import { FORMAS } from '../dominio/rotulos'
import type { Dados, Lancamento, Recorrencia } from '../dominio/tipos'
import { mensagemDeErro } from '../lib/erros'

type Aberto =
  | { tipo: 'lancamento'; lancamento?: Lancamento }
  | { tipo: 'recorrencia'; recorrencia?: Recorrencia }
  | { tipo: 'vincular'; recorrencia: Recorrencia }
  | null

export function Lancamentos() {
  const { dados, erro } = useDados()
  const [mes] = useMes()
  const [params, setParams] = useSearchParams()
  const aba = params.get('aba') === 'recorrentes' ? 'recorrentes' : 'lista'
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_PADRAO)
  const [aberto, setAberto] = useState<Aberto>(null)

  const trocarAba = (a: 'lista' | 'recorrentes') => {
    const p = new URLSearchParams(params)
    if (a === 'lista') p.delete('aba')
    else p.set('aba', a)
    setParams(p, { replace: true })
  }
  const dataSugerida = mes === mesDe(hojeLocal()) ? hojeLocal() : `${mes}-01`
  const fechar = () => setAberto(null)

  return (
    <section>
      <div className="cabecalho-pagina">
        <h1>Gastos do dia a dia</h1>
        <div className="acoes">
          {aba === 'lista' ? (
            <button type="button" className="secundario" onClick={() => setAberto({ tipo: 'lancamento' })}>
              <span className="rotulo">+ Novo lançamento</span>
              <span className="rotulo-curto">+ Novo</span>
            </button>
          ) : (
            <button type="button" className="secundario" onClick={() => setAberto({ tipo: 'recorrencia' })}>
              <span className="rotulo">+ Nova recorrência</span>
              <span className="rotulo-curto">+ Nova</span>
            </button>
          )}
          <Link className="botao-capsula" to={`/importar${params.get('mes') ? `?mes=${params.get('mes')}` : ''}`}>
            Importar extrato
          </Link>
        </div>
      </div>
      <SeletorMes />
      <div className="abas-pagina" role="tablist">
        <button type="button" role="tab" aria-selected={aba === 'lista'} className={aba === 'lista' ? '' : 'secundario'} onClick={() => trocarAba('lista')}>
          Lançamentos
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={aba === 'recorrentes'}
          className={aba === 'recorrentes' ? '' : 'secundario'}
          onClick={() => trocarAba('recorrentes')}
        >
          Recorrentes
        </button>
      </div>

      {erro && <p className="erro" role="alert">{erro}</p>}
      {!dados ? (
        <p className="sutil">Carregando…</p>
      ) : aba === 'lista' ? (
        <Lista dados={dados} mes={mes} filtros={filtros} setFiltros={setFiltros} abrir={setAberto} />
      ) : (
        <Recorrentes dados={dados} mes={mes} abrir={setAberto} />
      )}

      {aberto?.tipo === 'lancamento' && <FormLancamento lancamento={aberto.lancamento} dataSugerida={dataSugerida} aoFechar={fechar} />}
      {aberto?.tipo === 'recorrencia' && <FormRecorrencia recorrencia={aberto.recorrencia} aoFechar={fechar} />}
      {aberto?.tipo === 'vincular' && <FormVincularRecorrencia recorrencia={aberto.recorrencia} mes={mes} aoFechar={fechar} />}
    </section>
  )
}

function Lista(props: { dados: Dados; mes: string; filtros: Filtros; setFiltros: (f: Filtros) => void; abrir: (a: Aberto) => void }) {
  const { dados, mes, filtros, setFiltros, abrir } = props
  const [params] = useSearchParams()
  const todos = itensDoMes(dados, mes, hojeLocal())
  const visiveis = filtrar(todos, filtros)
  const t = totais(visiveis)
  const mudar = (f: Partial<Filtros>) => setFiltros({ ...filtros, ...f })
  const filtrando = JSON.stringify(filtros) !== JSON.stringify(FILTROS_PADRAO)

  const categorias = [
    ...dados.categorias.filter((c) => !c.arquivadaEm || todos.some((i) => i.categoria === c.id)).map((c) => ({ id: c.id, nome: c.nome })),
    { id: A_CLASSIFICAR, nome: 'A classificar' },
    ...(todos.some((i) => i.categoria === SEM_DETALHAMENTO) ? [{ id: SEM_DETALHAMENTO, nome: 'Cartão sem detalhamento' }] : []),
  ]
  const formas = [...new Set(todos.map((i) => i.forma))]
  const porDia = new Map<string, ItemDoDia[]>()
  for (const i of visiveis) porDia.set(i.data, [...(porDia.get(i.data) ?? []), i])
  const linkFatura = (id: string) => {
    const p = new URLSearchParams(params)
    p.delete('aba')
    p.set('id', id)
    return `/cartoes/fatura?${p}`
  }

  return (
    <>
      <div className="filtros-lista" role="group" aria-label="Filtros">
        <select aria-label="Mostrar" value={filtros.mostrar} onChange={(e) => mudar({ mostrar: e.target.value as Filtros['mostrar'] })}>
          <option value="tudo">Tudo</option>
          <option value="gastos">Só o que conta nos gastos</option>
          <option value="fora">Fora dos gastos</option>
        </select>
        <select aria-label="Categoria" value={filtros.categoria} onChange={(e) => mudar({ categoria: e.target.value })}>
          <option value="">Todas as categorias</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        <select aria-label="Forma de pagamento" value={filtros.forma} onChange={(e) => mudar({ forma: e.target.value as Filtros['forma'] })}>
          <option value="">Todas as formas</option>
          {formas.map((f) => (
            <option key={f} value={f}>
              {f === 'cartao' ? 'Cartão de crédito' : FORMAS[f]}
            </option>
          ))}
        </select>
        <input type="search" aria-label="Buscar" placeholder="Buscar descrição" value={filtros.busca} onChange={(e) => mudar({ busca: e.target.value })} />
        <button type="button" className={filtros.recorrentes ? 'chip ativo' : 'chip'} aria-pressed={filtros.recorrentes} onClick={() => mudar({ recorrentes: !filtros.recorrentes })}>
          Recorrentes
        </button>
        {filtrando && (
          <button type="button" className="link" onClick={() => setFiltros(FILTROS_PADRAO)}>
            Limpar filtros
          </button>
        )}
      </div>

      <p className="resumo-lista" role="status">
        <strong>{formatarReais(t.gastosCentavos)}</strong> em gastos · {t.quantidade} {t.quantidade === 1 ? 'lançamento' : 'lançamentos'}
        {t.previstasCentavos > 0 && <span className="sutil"> · {formatarReais(t.previstasCentavos)} previstos (não somam)</span>}
      </p>

      {visiveis.length === 0 ? (
        <p className="vazio">{todos.length === 0 ? `Nada em ${nomeDoMes(mes)} ainda.` : 'Nenhum lançamento com esses filtros.'}</p>
      ) : (
        [...porDia].map(([dia, itens]) => (
          <div key={dia} className="grupo-dia">
            <h2 className="titulo-dia">
              <span>{formatarData(dia)}</span>
              {itens.some((i) => i.contaNosGastos) && <span className="valor">{formatarReais(itens.reduce((a, i) => a + i.gastoCentavos, 0))}</span>}
            </h2>
            <ul className="lista">
              {itens.map((i) => {
                const conteudo = (
                  <>
                    <span className="item-texto">
                      <span className="item-titulo">{i.titulo}</span>
                      <span className="item-sub">
                        {i.situacaoRecorrencia && <span className={`selo selo-${i.situacaoRecorrencia === 'prevista' ? 'parcial' : 'vencida'}`}>{SITUACOES_RECORRENCIA[i.situacaoRecorrencia]}</span>}{' '}
                        {i.sub}
                      </span>
                    </span>
                    <span className={i.situacaoRecorrencia ? 'valor valor-previsto' : 'valor'}>
                      {i.contaNosGastos ? formatarReais(i.gastoCentavos) : i.valorContaCentavos > 0 ? `+${formatarReais(i.valorContaCentavos)}` : formatarReais(-i.valorContaCentavos)}
                    </span>
                  </>
                )
                const rec = i.situacaoRecorrencia ? dados.recorrencias.find((r) => r.id === i.recorrenciaId) : undefined
                return (
                  <li key={i.chave} className={i.situacaoRecorrencia ? 'item-previsto' : undefined}>
                    {i.lancamento ? (
                      <button type="button" className="linha-item" onClick={() => abrir({ tipo: 'lancamento', lancamento: i.lancamento })}>
                        {conteudo}
                      </button>
                    ) : i.faturaId ? (
                      <Link className="linha-item" to={linkFatura(i.faturaId)}>
                        {conteudo}
                      </Link>
                    ) : rec ? (
                      <button type="button" className="linha-item" onClick={() => abrir({ tipo: 'vincular', recorrencia: rec })}>
                        {conteudo}
                      </button>
                    ) : (
                      <div className="linha-item">{conteudo}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))
      )}
    </>
  )
}

function Recorrentes({ dados, mes, abrir }: { dados: Dados; mes: string; abrir: (a: Aberto) => void }) {
  const { recarregar } = useDados()
  const [erro, setErro] = useState('')
  const estados = estadoDasRecorrencias(dados, mes, hojeLocal())
  const r = resumoRecorrencias(estados)
  const inativas = dados.recorrencias.filter((x) => !x.ativa && !estados.some((e) => e.recorrencia.id === x.id))

  async function desvincular(tipo: 'lancamento' | 'compra', id: string) {
    setErro('')
    try {
      await vincularRecorrencia({ tipo, id }, null)
      await recarregar()
    } catch (e) {
      setErro(mensagemDeErro(e))
    }
  }

  return (
    <>
      <div className="indicadores">
        <div className="indicador">
          <span className="indicador-rotulo">Confirmadas</span>
          <span className="indicador-valor">{formatarReais(r.confirmadasCentavos)}</span>
          <span className="indicador-sub">Já estão nos gastos</span>
        </div>
        <div className="indicador">
          <span className="indicador-rotulo">Previstas</span>
          <span className="indicador-valor">{formatarReais(r.previstasCentavos)}</span>
          <span className="indicador-sub">Não somam até aparecer o lançamento</span>
        </div>
      </div>
      {r.naoApareceram > 0 && (
        <div className="aviso" role="note">
          <strong>
            {r.naoApareceram} {r.naoApareceram === 1 ? 'conta não apareceu' : 'contas não apareceram'} até o dia previsto
          </strong>
          <p className="ajuda">Vincule ao lançamento certo (pode ter vindo com outra descrição ou valor) ou confira se foi cobrada.</p>
        </div>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}

      {estados.length === 0 ? (
        <p className="vazio">
          Nenhuma conta recorrente. Cadastre academia, assinaturas, aluguel… para ver no começo do mês o que ainda vai sair, sem somar antes da hora.
        </p>
      ) : (
        <ul className="lista">
          {estados.map((e) => (
            <li key={e.recorrencia.id} className="linha-item">
              <span className="item-texto">
                <span className="item-titulo">
                  <button type="button" className="link link-inline" onClick={() => abrir({ tipo: 'recorrencia', recorrencia: e.recorrencia })}>
                    {e.recorrencia.nome}
                  </button>
                </span>
                <span className="item-sub">
                  <span className={`selo selo-${e.situacao === 'confirmada' ? 'paga' : e.situacao === 'prevista' ? 'parcial' : 'vencida'}`}>
                    {SITUACOES_RECORRENCIA[e.situacao]}
                  </span>{' '}
                  {e.vinculado
                    ? `${e.vinculado.descricao} · ${formatarData(e.vinculado.data)}`
                    : `${textoPrevisto(e)} · esperado ${formatarReais(e.recorrencia.valorEsperadoCentavos)}`}{' '}
                  · {descricaoDoMeio(e.recorrencia, dados)}
                </span>
              </span>
              <span className="lado-direito">
                <span className={e.vinculado ? 'valor' : 'valor valor-previsto'}>
                  {formatarReais(e.vinculado ? e.vinculado.valorCentavos : e.recorrencia.valorEsperadoCentavos)}
                </span>
                {e.vinculado ? (
                  <button type="button" className="link" onClick={() => void desvincular(e.vinculado!.tipo, e.vinculado!.id)}>
                    Desvincular
                  </button>
                ) : (
                  <button type="button" className="link" onClick={() => abrir({ tipo: 'vincular', recorrencia: e.recorrencia })}>
                    Vincular
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {inativas.length > 0 && (
        <p className="ajuda espaco-acima">
          Inativas (toque para editar ou reativar):{' '}
          {inativas.map((x) => (
            <button key={x.id} type="button" className="link link-inline" onClick={() => abrir({ tipo: 'recorrencia', recorrencia: x })}>
              {x.nome}
            </button>
          ))}
        </p>
      )}
    </>
  )
}
