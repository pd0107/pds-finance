import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Painel } from './Painel'
import { RodapeFormulario, useEnvio } from './Envio'
import { useDados } from '../dados/DadosProvider'
import {
  arquivarCartao,
  atualizarCartao,
  atualizarCompra,
  atualizarFatura,
  criarCartao,
  criarCompra,
  criarFatura,
  excluirCartao,
  excluirCompra,
  excluirFatura,
  registrarPagamento,
  vincularPagamento,
} from '../dados/repositorio'
import { estadoDaFatura } from '../dominio/calculos'
import { nomeDaFatura, pagamentosDisponiveis, valorSugeridoDoVinculo, vencimentoSugerido } from '../dominio/cartoes'
import { formatarData, formatarReais, hojeLocal, lerReais, mesDe, nomeDoMes, reaisParaCampo } from '../dominio/dinheiro'
import type { Cartao, CompraCartao, Fatura, Mes } from '../dominio/tipos'

const VALOR_INVALIDO = 'Informe um valor válido, por exemplo 1.234,56.'

function lerDia(texto: string): number | null | 'invalido' {
  if (!texto.trim()) return null
  const n = Number(texto)
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 'invalido'
}

// ---------- Cartão ----------

export function FormCartao({ cartao, aoFechar }: { cartao?: Cartao; aoFechar: () => void }) {
  const { dados } = useDados()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const [apelido, setApelido] = useState(cartao?.apelido ?? '')
  const [final, setFinal] = useState(cartao?.final ?? '')
  const [fechamento, setFechamento] = useState(cartao?.diaFechamento?.toString() ?? '')
  const [vencimento, setVencimento] = useState(cartao?.diaVencimento?.toString() ?? '')
  const temFaturas = !!cartao && !!dados?.faturas.some((f) => f.cartaoId === cartao.id)

  function salvar(e: FormEvent) {
    e.preventDefault()
    if (!apelido.trim()) return setErro('Dê um nome ao cartão, por exemplo "Itaú Visa".')
    if (final && !/^\d{4}$/.test(final)) return setErro('O final do cartão tem 4 números.')
    const diaFechamento = lerDia(fechamento)
    const diaVencimento = lerDia(vencimento)
    if (diaFechamento === 'invalido' || diaVencimento === 'invalido') return setErro('Os dias vão de 1 a 31.')
    const registro = { apelido, final: final || null, diaFechamento, diaVencimento }
    void executar(() => (cartao ? atualizarCartao(cartao.id, registro) : criarCartao(registro)))
  }

  return (
    <Painel titulo={cartao ? 'Editar cartão' : 'Novo cartão'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <label>
          Nome do cartão
          <input required maxLength={40} placeholder="Ex.: Itaú Visa" value={apelido} onChange={(e) => setApelido(e.target.value)} />
        </label>
        <label>
          Final (opcional)
          <input
            inputMode="numeric"
            maxLength={4}
            placeholder="1234"
            value={final}
            onChange={(e) => setFinal(e.target.value.replace(/\D/g, ''))}
          />
          <span className="ajuda">Só os 4 últimos números, para diferenciar cartões. Nunca o número completo.</span>
        </label>
        <div className="campos-lado">
          <label>
            Dia do fechamento
            <input inputMode="numeric" maxLength={2} placeholder="Opcional" value={fechamento} onChange={(e) => setFechamento(e.target.value)} />
          </label>
          <label>
            Dia do vencimento
            <input inputMode="numeric" maxLength={2} placeholder="Opcional" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
          </label>
        </div>
        <RodapeFormulario
          erro={erro}
          salvando={salvando}
          excluir={cartao && !temFaturas ? () => void executar(() => excluirCartao(cartao.id)) : undefined}
        />
        {cartao && (
          <div className="bloco-extra">
            {temFaturas && <p className="ajuda">Este cartão tem faturas, então não pode ser excluído. Arquive para escondê-lo.</p>}
            <button
              type="button"
              className="secundario"
              disabled={salvando}
              onClick={() => void executar(() => arquivarCartao(cartao.id, !cartao.arquivadoEm))}
            >
              {cartao.arquivadoEm ? 'Reativar cartão' : 'Arquivar cartão'}
            </button>
            {!cartao.arquivadoEm && (
              <span className="ajuda">Arquivado, ele some da lista e deixa de cobrar fatura nos meses seguintes. O histórico continua.</span>
            )}
          </div>
        )}
      </form>
    </Painel>
  )
}

// ---------- Fatura ----------

function lerTotal(texto: string): number | null {
  if (/^\s*0+([.,]0+)?\s*$/.test(texto)) return 0
  return lerReais(texto)
}

export function FormFatura({ cartao, mes, fatura, aoFechar }: { cartao: Cartao; mes: Mes; fatura?: Fatura; aoFechar: () => void }) {
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const [mesRef, setMesRef] = useState(fatura?.mesReferencia ?? mes)
  const [vencimento, setVencimento] = useState(fatura?.vencimento ?? vencimentoSugerido(cartao, mes) ?? '')
  const [total, setTotal] = useState(fatura ? reaisParaCampo(fatura.valorTotalCentavos) : '')

  function salvar(e: FormEvent) {
    e.preventDefault()
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesRef)) return setErro('Informe o mês no formato AAAA-MM, por exemplo 2026-11.')
    const valor = lerTotal(total)
    if (valor === null) return setErro(VALOR_INVALIDO)
    const registro = { cartaoId: cartao.id, mesReferencia: mesRef, vencimento: vencimento || null, valorTotalCentavos: valor }
    void executar(async () => {
      if (fatura) return atualizarFatura(fatura.id, registro)
      const id = await criarFatura(registro)
      const p = new URLSearchParams(params)
      p.set('id', id)
      p.set('mes', mesRef)
      navegar(`/cartoes/fatura?${p}`)
    })
  }

  return (
    <Painel titulo={fatura ? 'Editar fatura' : `Nova fatura · ${cartao.apelido}`} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <label>
          Total da fatura (R$)
          <input inputMode="decimal" placeholder="0,00" required value={total} onChange={(e) => setTotal(e.target.value)} />
          <span className="ajuda">Pode cadastrar só o total. As compras são opcionais e só mudam a distribuição por categoria.</span>
        </label>
        <div className="campos-lado">
          <label>
            Mês de referência
            <input type="month" required placeholder="AAAA-MM" value={mesRef} onChange={(e) => setMesRef(e.target.value)} />
          </label>
          <label>
            Vencimento
            <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
          </label>
        </div>
        <span className="ajuda">O total da fatura entra nos gastos de {/^\d{4}-\d{2}$/.test(mesRef) ? nomeDoMes(mesRef) : 'seu mês de referência'}.</span>
        <RodapeFormulario
          erro={erro}
          salvando={salvando}
          excluir={
            fatura
              ? () =>
                  void executar(async () => {
                    await excluirFatura(fatura.id)
                    navegar(`/cartoes?mes=${fatura.mesReferencia}`)
                  })
              : undefined
          }
          avisoExclusao="As compras desta fatura também serão apagadas. Os pagamentos continuam no extrato, sem fatura."
        />
      </form>
    </Painel>
  )
}

// ---------- Compra da fatura ----------

export function FormCompra({ fatura, compra, aoFechar }: { fatura: Fatura; compra?: CompraCartao; aoFechar: () => void }) {
  const { dados } = useDados()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const [data, setData] = useState(compra?.data ?? `${fatura.mesReferencia}-01`)
  const [descricao, setDescricao] = useState(compra?.descricao ?? '')
  const [valor, setValor] = useState(compra ? reaisParaCampo(compra.valorCentavos) : '')
  const [credito, setCredito] = useState(compra ? compra.valorCentavos < 0 : false)
  const [categoriaId, setCategoriaId] = useState(compra?.categoriaId ?? '')
  const categorias = (dados?.categorias ?? []).filter((c) => !c.arquivadaEm || c.id === categoriaId)

  function salvar(e: FormEvent) {
    e.preventDefault()
    const centavos = lerReais(valor)
    if (!centavos) return setErro(VALOR_INVALIDO)
    if (!descricao.trim()) return setErro('Informe uma descrição.')
    const registro = { faturaId: fatura.id, data, descricao, valorCentavos: credito ? -centavos : centavos, categoriaId: categoriaId || null }
    void executar(() => (compra ? atualizarCompra(compra.id, registro) : criarCompra(registro)))
  }

  return (
    <Painel titulo={compra ? 'Editar compra' : 'Nova compra na fatura'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <div className="campos-lado">
          <label>
            Valor (R$)
            <input inputMode="decimal" placeholder="0,00" required value={valor} onChange={(e) => setValor(e.target.value)} />
          </label>
          <label>
            Data da compra
            <input type="date" required value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        </div>
        <label>
          Descrição
          <input required maxLength={200} placeholder="Ex.: Restaurante Sabor Caseiro" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </label>
        <label className="opcao">
          <input type="checkbox" checked={credito} onChange={(e) => setCredito(e.target.checked)} /> Estorno ou crédito (abate da fatura)
        </label>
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
          {credito && <span className="ajuda">Use a categoria da compra original: o estorno abate dela.</span>}
        </label>
        <RodapeFormulario erro={erro} salvando={salvando} excluir={compra ? () => void executar(() => excluirCompra(compra.id)) : undefined} />
      </form>
    </Painel>
  )
}

// ---------- Vínculo pagamento ↔ fatura ----------

const NOVO = '__novo__'

/** A partir da fatura: escolher qual pagamento do extrato a pagou (ou registrar um novo). */
export function FormVinculoDaFatura({ fatura, aoFechar }: { fatura: Fatura; aoFechar: () => void }) {
  const { dados } = useDados()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const disponiveis = dados ? pagamentosDisponiveis(dados) : []
  const saldo = dados ? estadoDaFatura(fatura, dados, hojeLocal()).saldoAPagarCentavos : 0
  const [escolhido, setEscolhido] = useState(disponiveis[0]?.lancamento.id ?? NOVO)
  const pendente = disponiveis.find((p) => p.lancamento.id === escolhido)?.pendenteCentavos
  const sugerido = pendente === undefined ? saldo : valorSugeridoDoVinculo(pendente, saldo)
  const [valor, setValor] = useState(sugerido ? reaisParaCampo(sugerido) : '')
  const [data, setData] = useState(fatura.vencimento && fatura.vencimento <= hojeLocal() ? fatura.vencimento : hojeLocal())
  const cartao = dados?.cartoes.find((c) => c.id === fatura.cartaoId)?.apelido ?? 'cartão'
  const [descricao, setDescricao] = useState(`PAGAMENTO FATURA ${cartao.toUpperCase()}`)

  function escolher(id: string) {
    setEscolhido(id)
    const p = disponiveis.find((x) => x.lancamento.id === id)?.pendenteCentavos
    const v = p === undefined ? saldo : valorSugeridoDoVinculo(p, saldo)
    setValor(v ? reaisParaCampo(v) : '')
  }

  function salvar(e: FormEvent) {
    e.preventDefault()
    const centavos = lerReais(valor)
    if (!centavos) return setErro(VALOR_INVALIDO)
    if (escolhido === NOVO) {
      if (!descricao.trim()) return setErro('Informe uma descrição.')
      return void executar(() => registrarPagamento(fatura.id, data, descricao, centavos))
    }
    if (pendente !== undefined && centavos > pendente)
      return setErro(`Desse pagamento só sobram ${formatarReais(pendente)} para vincular.`)
    void executar(() => vincularPagamento(escolhido, fatura.id, centavos))
  }

  return (
    <Painel titulo="Vincular pagamento" aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <p className="ajuda">
          Fatura {dados ? nomeDaFatura(dados, fatura) : ''} · falta pagar {formatarReais(saldo)}
        </p>
        <fieldset className="opcoes">
          <legend>Qual pagamento quitou esta fatura?</legend>
          {disponiveis.map((p) => (
            <label key={p.lancamento.id} className="opcao opcao-pagamento">
              <input type="radio" name="pagamento" checked={escolhido === p.lancamento.id} onChange={() => escolher(p.lancamento.id)} />
              <span className="item-texto">
                <span className="item-titulo">{p.lancamento.descricaoOriginal}</span>
                <span className="item-sub">
                  {formatarData(p.lancamento.data)} · {formatarReais(p.pendenteCentavos)}
                  {p.pendenteCentavos !== -p.lancamento.valorCentavos ? ' ainda livres' : ''}
                </span>
              </span>
            </label>
          ))}
          <label className="opcao">
            <input type="radio" name="pagamento" checked={escolhido === NOVO} onChange={() => escolher(NOVO)} /> Registrar um pagamento
            que não está na lista
          </label>
        </fieldset>

        {escolhido === NOVO && (
          <>
            <div className="campos-lado">
              <label>
                Data do pagamento
                <input type="date" required value={data} onChange={(e) => setData(e.target.value)} />
              </label>
              <label>
                Valor pago (R$)
                <input inputMode="decimal" placeholder="0,00" required value={valor} onChange={(e) => setValor(e.target.value)} />
              </label>
            </div>
            <label>
              Descrição
              <input required maxLength={200} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
              <span className="ajuda">Vira um lançamento "Pagamento de fatura" na conta, fora dos gastos.</span>
            </label>
          </>
        )}
        {escolhido !== NOVO && (
          <label>
            Valor que foi para esta fatura (R$)
            <input inputMode="decimal" placeholder="0,00" required value={valor} onChange={(e) => setValor(e.target.value)} />
            <span className="ajuda">Se o pagamento cobriu mais de uma fatura, informe só a parte desta.</span>
          </label>
        )}
        <RodapeFormulario erro={erro} salvando={salvando} rotuloSalvar="Vincular" />
      </form>
    </Painel>
  )
}

/** A partir de um pagamento sem fatura: escolher a fatura que ele pagou. */
export function FormVinculoDoPagamento({ lancamentoId, aoFechar, aoCriarFatura }: { lancamentoId: string; aoFechar: () => void; aoCriarFatura: () => void }) {
  const { dados } = useDados()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const pagamento = dados ? pagamentosDisponiveis(dados).find((p) => p.lancamento.id === lancamentoId) : undefined
  const hoje = hojeLocal()
  const faturas = (dados?.faturas ?? [])
    .map((f) => ({ f, saldo: estadoDaFatura(f, dados!, hoje).saldoAPagarCentavos }))
    .sort((a, b) => b.f.mesReferencia.localeCompare(a.f.mesReferencia))
  // Sugestão: a fatura em aberto do mês do pagamento; senão, a mais recente em aberto.
  const mesPagamento = pagamento ? mesDe(pagamento.lancamento.data) : ''
  const sugerida =
    faturas.find((x) => x.saldo > 0 && x.f.mesReferencia === mesPagamento) ?? faturas.find((x) => x.saldo > 0) ?? faturas[0]
  const [faturaId, setFaturaId] = useState(sugerida?.f.id ?? '')
  const sugestaoValor = (id: string) => {
    const s = faturas.find((x) => x.f.id === id)?.saldo ?? 0
    return pagamento ? valorSugeridoDoVinculo(pagamento.pendenteCentavos, s) : 0
  }
  const [valor, setValor] = useState(() => {
    const v = sugestaoValor(faturaId)
    return v ? reaisParaCampo(v) : ''
  })

  if (!dados || !pagamento) return null

  function salvar(e: FormEvent) {
    e.preventDefault()
    const centavos = lerReais(valor)
    if (!centavos) return setErro(VALOR_INVALIDO)
    if (!faturaId) return setErro('Escolha a fatura.')
    if (centavos > pagamento!.pendenteCentavos) return setErro(`Desse pagamento só sobram ${formatarReais(pagamento!.pendenteCentavos)} para vincular.`)
    void executar(() => vincularPagamento(lancamentoId, faturaId, centavos))
  }

  return (
    <Painel titulo="Qual fatura este pagamento quitou?" aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <p className="ajuda">
          {pagamento.lancamento.descricaoOriginal} · {formatarData(pagamento.lancamento.data)} · {formatarReais(pagamento.pendenteCentavos)} sem fatura
        </p>
        {faturas.length === 0 ? (
          <>
            <p>Nenhuma fatura cadastrada ainda. Cadastre a fatura (pode ser só o total) e depois vincule este pagamento.</p>
            <div className="acoes">
              <button type="button" onClick={aoCriarFatura}>
                Ir para os cartões
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              Fatura
              <select
                value={faturaId}
                onChange={(e) => {
                  setFaturaId(e.target.value)
                  const v = sugestaoValor(e.target.value)
                  setValor(v ? reaisParaCampo(v) : '')
                }}
              >
                {faturas.map(({ f, saldo }) => (
                  <option key={f.id} value={f.id}>
                    {nomeDaFatura(dados, f)} · {saldo > 0 ? `falta ${formatarReais(saldo)}` : 'paga'}
                  </option>
                ))}
              </select>
              <span className="ajuda">Se a fatura ainda não existe, cadastre-a primeiro na aba Cartões (pode ser só o total).</span>
            </label>
            <label>
              Valor que foi para esta fatura (R$)
              <input inputMode="decimal" required value={valor} onChange={(e) => setValor(e.target.value)} />
            </label>
            <RodapeFormulario erro={erro} salvando={salvando} rotuloSalvar="Vincular" />
          </>
        )}
      </form>
    </Painel>
  )
}
