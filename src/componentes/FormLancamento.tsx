import { useState, type FormEvent } from 'react'
import { Painel } from './Painel'
import { useDados } from '../dados/DadosProvider'
import { atualizarLancamento, criarCategoriaInvestimento, criarLancamento, excluirLancamento, salvarRegras, vincularPagamento } from '../dados/repositorio'
import { chaveDaDescricao, sugerirFatura } from '../dominio/classificacao'
import { estadoDaFatura } from '../dominio/calculos'
import { nomeDaFatura } from '../dominio/cartoes'
import { formatarReais, hojeLocal, lerReais, reaisParaCampo } from '../dominio/dinheiro'
import { FORMAS, ORDEM_TIPOS, TIPOS } from '../dominio/rotulos'
import type { FormaPagamento, Lancamento, TipoLancamento } from '../dominio/tipos'
import { mensagemDeErro } from '../lib/erros'

const NOVA = '__nova__'

type Props = {
  /** Sem lançamento: cria um novo. Com lançamento: edita. */
  lancamento?: Lancamento
  dataSugerida?: string
  aoFechar: () => void
}

export function FormLancamento({ lancamento, dataSugerida, aoFechar }: Props) {
  const { dados, recarregar } = useDados()
  const [tipo, setTipo] = useState<TipoLancamento>(lancamento?.tipo ?? 'despesa')
  const [data, setData] = useState(lancamento?.data ?? dataSugerida ?? hojeLocal())
  const [descricao, setDescricao] = useState(lancamento?.descricaoOriginal ?? '')
  const [valor, setValor] = useState(lancamento ? reaisParaCampo(lancamento.valorCentavos) : '')
  const [entrada, setEntrada] = useState(lancamento ? lancamento.valorCentavos > 0 : false)
  const [forma, setForma] = useState<FormaPagamento>(lancamento?.formaPagamento ?? 'pix')
  const [categoriaId, setCategoriaId] = useState(lancamento?.categoriaId ?? '')
  const [investimentoId, setInvestimentoId] = useState(lancamento?.categoriaInvestimentoId ?? '')
  const [novoInvestimento, setNovoInvestimento] = useState('')
  const [faturaEscolhida, setFaturaEscolhida] = useState<string | null>(null)
  const [aplicarFuturos, setAplicarFuturos] = useState(false)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false)

  const info = TIPOS[tipo]
  const usaCategoria = tipo === 'despesa' || tipo === 'estorno'
  const usaInvestimento = tipo === 'aporte' || tipo === 'retirada'
  const categorias = (dados?.categorias ?? []).filter((c) => !c.arquivadaEm || c.id === categoriaId)
  const investimentos = (dados?.categoriasInvestimento ?? []).filter((c) => !c.arquivadaEm || c.id === investimentoId)
  const hoje = hojeLocal()
  // Pagamento de fatura: ao criar, já dá para dizer qual fatura foi paga. Ao editar, mostra os vínculos.
  const faturasEmAberto = dados
    ? dados.faturas
        .map((f) => ({ f, saldo: estadoDaFatura(f, dados, hoje).saldoAPagarCentavos }))
        .filter((x) => x.saldo > 0)
        .sort((a, b) => b.f.mesReferencia.localeCompare(a.f.mesReferencia))
    : []
  const vinculos = lancamento && dados ? dados.pagamentos.filter((p) => p.lancamentoId === lancamento.id) : []
  // Sem escolha do usuário, sugere a fatura em aberto de valor compatível com o que foi digitado.
  const centavosDigitados = lerReais(valor)
  const faturaSugerida = dados && centavosDigitados ? sugerirFatura(dados, centavosDigitados, data, hoje) : undefined
  const faturaId = faturaEscolhida ?? faturaSugerida?.id ?? ''
  const chaveRegra = chaveDaDescricao(descricao)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const centavos = lerReais(valor)
    if (!centavos) return setErro('Informe um valor válido, por exemplo 1.234,56.')
    if (!descricao.trim()) return setErro('Informe uma descrição.')
    if (usaInvestimento && !investimentoId) return setErro('Escolha a categoria do investimento.')
    if (usaInvestimento && investimentoId === NOVA && !novoInvestimento.trim()) return setErro('Dê um nome à nova categoria de investimento.')

    const positivo = info.sentido === 'entrada' || (info.sentido === 'livre' && entrada)
    setSalvando(true)
    try {
      let invId: string | null = usaInvestimento ? investimentoId : null
      if (invId === NOVA) invId = await criarCategoriaInvestimento(novoInvestimento)
      const registro = {
        data,
        descricaoOriginal: descricao,
        valorCentavos: positivo ? centavos : -centavos,
        tipo,
        formaPagamento: forma,
        categoriaId: usaCategoria && categoriaId ? categoriaId : null,
        categoriaInvestimentoId: invId,
      }
      if (aplicarFuturos && chaveRegra) {
        await salvarRegras([
          {
            padraoDescricao: chaveRegra,
            tipo,
            categoriaId: registro.categoriaId,
            categoriaInvestimentoId: registro.categoriaInvestimentoId,
          },
        ])
      }
      if (lancamento) await atualizarLancamento(lancamento.id, registro)
      else {
        const id = await criarLancamento(registro)
        if (tipo === 'pagamento_fatura' && faturaId) {
          // Se o vínculo falhar, desfaz o lançamento para não ficar meio salvo.
          await vincularPagamento(id, faturaId, centavos).catch(async (e) => {
            await excluirLancamento(id)
            throw e
          })
        }
      }
      await recarregar()
      aoFechar()
    } catch (err) {
      setErro(mensagemDeErro(err))
    } finally {
      setSalvando(false)
    }
  }

  async function excluir() {
    if (!lancamento) return
    setSalvando(true)
    try {
      await excluirLancamento(lancamento.id)
      await recarregar()
      aoFechar()
    } catch (err) {
      setErro(mensagemDeErro(err))
      setSalvando(false)
    }
  }

  return (
    <Painel titulo={lancamento ? 'Editar lançamento' : 'Novo lançamento'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <label>
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoLancamento)}>
            {ORDEM_TIPOS.map((t) => (
              <option key={t} value={t}>
                {TIPOS[t].rotulo}
              </option>
            ))}
          </select>
          <span className="ajuda">{info.ajuda}</span>
        </label>

        <div className="campos-lado">
          <label>
            Valor (R$)
            <input inputMode="decimal" placeholder="0,00" required value={valor} onChange={(e) => setValor(e.target.value)} />
          </label>
          <label>
            Data
            <input type="date" required value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>

        {info.sentido === 'livre' && (
          <fieldset className="opcoes">
            <legend>Sentido</legend>
            <label className="opcao">
              <input type="radio" checked={!entrada} onChange={() => setEntrada(false)} /> Saiu desta conta
            </label>
            <label className="opcao">
              <input type="radio" checked={entrada} onChange={() => setEntrada(true)} /> Entrou nesta conta
            </label>
          </fieldset>
        )}

        <label>
          Descrição
          <input required maxLength={200} placeholder="Ex.: Supermercado Boa Compra" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>

        {usaCategoria && (
          <label>
            Categoria
            <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
              <option value="">A classificar</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
            {categorias.length === 0 && <span className="ajuda">Crie categorias na aba Ajustes.</span>}
          </label>
        )}

        {usaInvestimento && (
          <>
            <label>
              Investimento
              <select required value={investimentoId} onChange={(e) => setInvestimentoId(e.target.value)}>
                <option value="" disabled>
                  Escolha…
                </option>
                {investimentos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
                <option value={NOVA}>+ Nova categoria de investimento…</option>
              </select>
            </label>
            {investimentoId === NOVA && (
              <label>
                Nome da nova categoria
                <input maxLength={60} placeholder="Ex.: Reserva de emergência" value={novoInvestimento} onChange={(e) => setNovoInvestimento(e.target.value)} />
              </label>
            )}
          </>
        )}

        {tipo === 'pagamento_fatura' && !lancamento && (
          <label>
            Fatura paga
            <select value={faturaId} onChange={(e) => setFaturaEscolhida(e.target.value)}>
              <option value="">Vincular depois</option>
              {faturasEmAberto.map(({ f, saldo }) => (
                <option key={f.id} value={f.id}>
                  {nomeDaFatura(dados!, f)} · falta {formatarReais(saldo)}
                </option>
              ))}
            </select>
            <span className="ajuda">
              {faturaId && faturaEscolhida === null ? 'Sugerida pelo valor. ' : ''}
              {faturaId ? 'O valor inteiro vai para esta fatura. Para dividir entre faturas, use a aba Cartões.' : 'Sem fatura, o mês fica marcado como parcial até você vincular.'}
            </span>
          </label>
        )}
        {tipo === 'pagamento_fatura' && lancamento && dados && (
          <p className="ajuda">
            {vinculos.length === 0
              ? 'Ainda sem fatura. Vincule na aba Cartões.'
              : 'Pagou: ' +
                vinculos
                  .map((v) => {
                    const f = dados.faturas.find((x) => x.id === v.faturaId)
                    return `${f ? nomeDaFatura(dados, f) : 'fatura'} (${formatarReais(v.valorCentavos)})`
                  })
                  .join(', ')}
          </p>
        )}

        <label>
          Forma de pagamento
          <select value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
            {Object.entries(FORMAS).map(([v, r]) => (
              <option key={v} value={v}>
                {r}
              </option>
            ))}
          </select>
        </label>

        {chaveRegra && (
          <label className="opcao aplicar-futuros">
            <input type="checkbox" checked={aplicarFuturos} onChange={(e) => setAplicarFuturos(e.target.checked)} />
            Aplicar a futuros lançamentos de “{chaveRegra}”
          </label>
        )}

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}

        <div className="acoes">
          <button type="submit" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
          {lancamento &&
            (confirmandoExclusao ? (
              <button type="button" className="perigo" disabled={salvando} onClick={excluir} title={vinculos.length ? 'O vínculo com a fatura também será desfeito.' : undefined}>
                Confirmar exclusão
              </button>
            ) : (
              <button type="button" className="secundario" onClick={() => setConfirmandoExclusao(true)}>
                Excluir
              </button>
            ))}
        </div>
      </form>
    </Painel>
  )
}
