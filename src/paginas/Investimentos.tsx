import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Painel } from '../componentes/Painel'
import { RodapeFormulario, useEnvio } from '../componentes/Envio'
import { SeletorMes, useMes } from '../componentes/SeletorMes'
import { Constancia } from '../componentes/Constancia'
import { GraficoColunas, Losangos, Secao } from '../componentes/Visual'
import { useDados } from '../dados/DadosProvider'
import { arquivarCategoriaInvestimento, atualizarCategoriaInvestimento, criarCategoriaInvestimento } from '../dados/repositorio'
import { resumoDoMes, resumoInvestimentos, type ResumoInvestimento } from '../dominio/calculos'
import { formatarReais, hojeLocal, nomeDoMes, somarMeses } from '../dominio/dinheiro'
import type { CategoriaInvestimento } from '../dominio/tipos'

export const INDICADORES = {
  saldo: { rotulo: 'Aportes menos retiradas', ajuda: 'Para reserva, poupança, corretora: quanto você colocou menos o que tirou.' },
  total_pago: { rotulo: 'Total pago', ajuda: 'Para consórcio, previdência, parcelas: soma do que já foi pago e quantas parcelas.' },
} as const

export function Investimentos() {
  const { dados, erro } = useDados()
  const [mes, setMes] = useMes()
  const [params] = useSearchParams()
  const [editando, setEditando] = useState<CategoriaInvestimento | 'nova' | null>(null)
  const [verArquivadas, setVerArquivadas] = useState(false)

  if (erro) return <p className="erro" role="alert">{erro}</p>
  if (!dados) return <p className="sutil">Carregando…</p>

  const doMes = resumoDoMes(dados, mes, hojeLocal())
  const acumulado = resumoInvestimentos(dados, mes)
  const ativas = acumulado.filter((r) => !r.categoria.arquivadaEm)
  const arquivadas = acumulado.filter((r) => r.categoria.arquivadaEm)
  const link = (id: string) => {
    const p = new URLSearchParams(params)
    p.set('id', id)
    return `/investimentos/categoria?${p}`
  }

  const meses = Array.from({ length: 6 }, (_, i) => somarMeses(mes, i - 5))
  const aportesPorMes = meses.map((m) => {
    const r = resumoDoMes(dados, m, hojeLocal())
    return { chave: m, rotulo: nomeDoMes(m).slice(0, 3), titulo: nomeDoMes(m), valorCentavos: r.aportesCentavos }
  })

  return (
    <section>
      <div className="cabecalho-pagina">
        <h1>Investimentos</h1>
        <button type="button" className="secundario" onClick={() => setEditando('nova')}>
          + Nova categoria
        </button>
      </div>
      <SeletorMes />

      <div className="indicadores">
        <div className="indicador">
          <span className="indicador-rotulo">Aportes no mês</span>
          <span className="indicador-valor">{formatarReais(doMes.aportesCentavos)}</span>
          <span className="indicador-sub">Não contam nos gastos</span>
        </div>
        <div className="indicador">
          <span className="indicador-rotulo">Retiradas no mês</span>
          <span className="indicador-valor">{formatarReais(doMes.retiradasCentavos)}</span>
          <span className="indicador-sub">Voltaram para a conta</span>
        </div>
      </div>

      <Secao id="titulo-constancia" etiqueta="Hábito" titulo="Constância financeira">
        <Constancia dados={dados} mes={mes} hoje={hojeLocal()} />
      </Secao>

      <Secao id="titulo-aportes" etiqueta="Mês a mês" titulo="Aportes por mês">
        <GraficoColunas
          pontos={aportesPorMes}
          escolhido={mes}
          aoAbrir={setMes}
          textoAbrir="Abrir este mês"
          legenda="Soma dos aportes de todas as categorias. Toque numa coluna para ver o valor."
        />
      </Secao>

      <Secao id="titulo-categorias-inv" etiqueta="Categorias" titulo={`Acumulado até ${nomeDoMes(mes)}`}>
        {ativas.length === 0 ? (
          <p className="vazio">
            Nenhuma categoria de investimento. Crie uma (por exemplo "Reserva de emergência" ou "Consórcio") e use o tipo "Aporte em
            investimento" nos lançamentos.
          </p>
        ) : (
          <ul className="investimentos-grade">
            {ativas.map((r) => (
              <ItemInvestimento key={r.categoria.id} r={r} mes={mes} para={link(r.categoria.id)} />
            ))}
          </ul>
        )}

        {arquivadas.length > 0 && (
          <div className="espaco-acima">
            <button type="button" className="link" aria-expanded={verArquivadas} onClick={() => setVerArquivadas(!verArquivadas)}>
              {verArquivadas ? '−' : '+'} Categorias arquivadas ({arquivadas.length})
            </button>
            {verArquivadas && (
              <ul className="investimentos-grade">
                {arquivadas.map((r) => (
                  <ItemInvestimento key={r.categoria.id} r={r} mes={mes} para={link(r.categoria.id)} />
                ))}
              </ul>
            )}
          </div>
        )}
      </Secao>

      {editando && <FormInvestimento categoria={editando === 'nova' ? undefined : editando} aoFechar={() => setEditando(null)} />}
    </section>
  )
}

function ItemInvestimento({ r, mes, para }: { r: ResumoInvestimento; mes: string; para: string }) {
  const noMes = r.porMes.find((m) => m.mes === mes)
  const detalhe =
    r.categoria.indicador === 'total_pago'
      ? `${r.quantidadeAportes} ${r.quantidadeAportes === 1 ? 'parcela paga' : 'parcelas pagas'}`
      : `Aportes ${formatarReais(r.aportesCentavos)} · retiradas ${formatarReais(r.retiradasCentavos)}`
  return (
    <li>
      <Link className="cartao-investimento" to={para}>
        <span className="cartao-investimento-nome">
          <Losangos cheios={r.categoria.indicador === 'total_pago' ? [0, 1, 2, 3, 4, 5] : [0, 2, 4, 6, 8]} />
          {r.categoria.nome}
        </span>
        <span className="indicador-rotulo">{r.rotuloIndicador}</span>
        <span className="cartao-investimento-valor">{formatarReais(r.indicadorCentavos)}</span>
        <span className="item-sub">{detalhe}</span>
        <span className="cartao-investimento-mes">
          <span>Neste mês</span>
          <span className="valor">{formatarReais(noMes?.aportesCentavos ?? 0)}</span>
        </span>
      </Link>
    </li>
  )
}

export function FormInvestimento({ categoria, aoFechar }: { categoria?: CategoriaInvestimento; aoFechar: () => void }) {
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const [nome, setNome] = useState(categoria?.nome ?? '')
  const [indicador, setIndicador] = useState<'saldo' | 'total_pago'>(categoria?.indicador ?? 'saldo')

  function salvar(e: FormEvent) {
    e.preventDefault()
    if (!nome.trim()) return setErro('Dê um nome à categoria.')
    void executar(() => (categoria ? atualizarCategoriaInvestimento(categoria.id, nome, indicador) : criarCategoriaInvestimento(nome, indicador)))
  }

  return (
    <Painel titulo={categoria ? 'Editar categoria de investimento' : 'Nova categoria de investimento'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <label>
          Nome
          <input required maxLength={60} placeholder="Ex.: Reserva de emergência" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <fieldset className="opcoes">
          <legend>O que mostrar</legend>
          {(Object.keys(INDICADORES) as (keyof typeof INDICADORES)[]).map((k) => (
            <label key={k} className="opcao opcao-pagamento">
              <input type="radio" name="indicador" checked={indicador === k} onChange={() => setIndicador(k)} />
              <span className="item-texto">
                <span>{INDICADORES[k].rotulo}</span>
                <span className="item-sub">{INDICADORES[k].ajuda}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <RodapeFormulario erro={erro} salvando={salvando} />
        {categoria && (
          <div className="bloco-extra">
            <button
              type="button"
              className="secundario"
              disabled={salvando}
              onClick={() => void executar(() => arquivarCategoriaInvestimento(categoria.id, !categoria.arquivadaEm))}
            >
              {categoria.arquivadaEm ? 'Reativar categoria' : 'Arquivar categoria'}
            </button>
            {!categoria.arquivadaEm && (
              <span className="ajuda">Arquivada, ela some dos seletores de novos lançamentos. Os meses anteriores continuam com os valores dela.</span>
            )}
          </div>
        )}
      </form>
    </Painel>
  )
}
