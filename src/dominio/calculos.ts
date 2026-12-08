import { diaSeguinte, formatarReais, mesDe, primeiroDia, ultimoDia } from './dinheiro'
import type { CategoriaInvestimento, CompraCartao, Dados, Data, Fatura, Lancamento, Mes, PagamentoFatura } from './tipos'

// Motor de cálculo: funções puras, sem banco nem tela. Tudo o que o painel mostra sai daqui.
//
// Critério do mês (visível no painel):
//   * despesas e estornos da conta entram no mês da DATA DO LANÇAMENTO;
//   * gastos do cartão entram no MÊS DE REFERÊNCIA DA FATURA, pelo valor total da fatura.
// Ficam fora dos gastos: pagamento de fatura, transferência própria, aporte, retirada e receita.
// Estorno: abate no mês em que aparece, na categoria da compra original.

export const A_CLASSIFICAR = 'a_classificar'
export const SEM_DETALHAMENTO = 'cartao_sem_detalhamento'
export const CRITERIO_DO_MES =
  'Conta: mês da data do lançamento · Cartão: mês de referência da fatura · Estornos abatem no mês em que aparecem'

/** De onde vem cada pedaço de um total: é o que o app lista ao tocar num valor. */
export type Origem =
  | { tipo: 'lancamento'; id: string; valorCentavos: number }
  | { tipo: 'compra'; id: string; faturaId: string; valorCentavos: number }
  | { tipo: 'fatura_sem_detalhe'; faturaId: string; valorCentavos: number }

export type FatiaCategoria = { chave: string; nome: string; valorCentavos: number; origens: Origem[] }

export type SituacaoFatura = 'paga' | 'parcial' | 'em_aberto' | 'vencida'

export type EstadoFatura = {
  fatura: Fatura
  pagoCentavos: number
  saldoAPagarCentavos: number
  excedenteCentavos: number
  situacao: SituacaoFatura
  identificadoCentavos: number
  semDetalhamentoCentavos: number
  /** Compras detalhadas somam mais que o total informado da fatura. */
  comprasExcedemTotal: boolean
}

export type PagamentoSemFatura = { lancamentoId: string; data: Data; pendenteCentavos: number }

export type ResumoDoMes = {
  mes: Mes
  gastosCentavos: number
  porCategoria: FatiaCategoria[]
  aportesCentavos: number
  retiradasCentavos: number
  receitasCentavos: number
  aportesPorCategoria: { categoria: CategoriaInvestimento; aportesCentavos: number; retiradasCentavos: number }[]
  faturas: EstadoFatura[]
  aPagarCentavos: number
  pagamentosSemFatura: PagamentoSemFatura[]
  parcial: boolean
  motivosParcial: string[]
}

const soma = (valores: number[]) => valores.reduce((a, b) => a + b, 0)

// ---------- Faturas ----------

export function pagoNaFatura(faturaId: string, pagamentos: PagamentoFatura[]): number {
  return soma(pagamentos.filter((p) => p.faturaId === faturaId).map((p) => p.valorCentavos))
}

export function estadoDaFatura(fatura: Fatura, dados: Pick<Dados, 'compras' | 'pagamentos'>, hoje: Data): EstadoFatura {
  const pago = pagoNaFatura(fatura.id, dados.pagamentos)
  const total = fatura.valorTotalCentavos
  const saldo = Math.max(total - pago, 0)
  const identificado = soma(dados.compras.filter((c) => c.faturaId === fatura.id).map((c) => c.valorCentavos))

  let situacao: SituacaoFatura
  if (saldo === 0) situacao = 'paga'
  else if (fatura.vencimento && hoje > fatura.vencimento) situacao = 'vencida'
  else if (pago > 0) situacao = 'parcial'
  else situacao = 'em_aberto'

  return {
    fatura,
    pagoCentavos: pago,
    saldoAPagarCentavos: saldo,
    excedenteCentavos: Math.max(pago - total, 0),
    situacao,
    identificadoCentavos: identificado,
    semDetalhamentoCentavos: total - identificado,
    comprasExcedemTotal: identificado > total,
  }
}

/** Pagamentos de cartão no extrato que ainda não foram (totalmente) vinculados a uma fatura. */
export function pagamentosSemFatura(lancamentos: Lancamento[], pagamentos: PagamentoFatura[]): PagamentoSemFatura[] {
  return lancamentos
    .filter((l) => l.tipo === 'pagamento_fatura')
    .map((l) => {
      const vinculado = soma(pagamentos.filter((p) => p.lancamentoId === l.id).map((p) => p.valorCentavos))
      return { lancamentoId: l.id, data: l.data, pendenteCentavos: Math.abs(l.valorCentavos) - vinculado }
    })
    .filter((p) => p.pendenteCentavos > 0)
}

// ---------- Categorias ----------

function categoriaDoLancamento(l: Lancamento, porId: Map<string, Lancamento>): string {
  if (l.categoriaId) return l.categoriaId
  const original = l.estornoDeId ? porId.get(l.estornoDeId) : undefined
  return original?.categoriaId ?? A_CLASSIFICAR
}

function categoriaDaCompra(c: CompraCartao, porId: Map<string, CompraCartao>): string {
  if (c.categoriaId) return c.categoriaId
  const original = c.estornoDeId ? porId.get(c.estornoDeId) : undefined
  return original?.categoriaId ?? A_CLASSIFICAR
}

function nomeDaCategoria(chave: string, dados: Dados): string {
  if (chave === A_CLASSIFICAR) return 'A classificar'
  if (chave === SEM_DETALHAMENTO) return 'Cartão sem detalhamento'
  return dados.categorias.find((c) => c.id === chave)?.nome ?? 'Categoria removida'
}

// ---------- Mês parcial ----------

function diasSemExtrato(mes: Mes, hoje: Data, dados: Dados): { faltando: number; total: number } {
  const fim = ultimoDia(mes) < hoje ? ultimoDia(mes) : hoje
  let faltando = 0
  let total = 0
  for (let d = primeiroDia(mes); d <= fim; d = diaSeguinte(d)) {
    total++
    if (!dados.importacoes.some((i) => i.periodoInicio <= d && d <= i.periodoFim)) faltando++
  }
  return { faltando, total }
}

function motivosDeMesParcial(mes: Mes, hoje: Data, dados: Dados, semFatura: PagamentoSemFatura[]): string[] {
  const motivos: string[] = []
  if (mes > mesDe(hoje)) return ['Mês ainda não começou']
  if (mes === mesDe(hoje)) motivos.push('Mês em andamento')

  const { faltando, total } = diasSemExtrato(mes, hoje, dados)
  if (faltando > 0 && faltando === total) motivos.push('Nenhum extrato da conta importado para este mês')
  else if (faltando > 0) motivos.push(`Extrato da conta não cobre ${faltando} ${faltando === 1 ? 'dia' : 'dias'} do mês`)

  for (const cartao of dados.cartoes.filter((c) => !c.arquivadoEm)) {
    const faturas = dados.faturas.filter((f) => f.cartaoId === cartao.id)
    const jaAcompanhado = faturas.some((f) => f.mesReferencia <= mes)
    if (jaAcompanhado && !faturas.some((f) => f.mesReferencia === mes)) {
      motivos.push(`Falta a fatura de ${cartao.apelido}`)
    }
  }

  const pendente = soma(semFatura.map((p) => p.pendenteCentavos))
  if (pendente > 0) motivos.push(`${formatarReais(pendente)} em pagamento de cartão sem fatura cadastrada`)
  return motivos
}

// ---------- Resumo do mês ----------

export function resumoDoMes(dados: Dados, mes: Mes, hoje: Data): ResumoDoMes {
  const lancamentosPorId = new Map(dados.lancamentos.map((l) => [l.id, l]))
  const comprasPorId = new Map(dados.compras.map((c) => [c.id, c]))
  const doMes = dados.lancamentos.filter((l) => mesDe(l.data) === mes)

  const partes: { chave: string; origem: Origem }[] = []

  // Conta corrente: despesas somam, estornos abatem.
  for (const l of doMes) {
    if (l.tipo === 'despesa' || l.tipo === 'estorno') {
      const valor = -l.valorCentavos // despesa (−) vira gasto positivo; estorno (+) vira gasto negativo
      partes.push({ chave: categoriaDoLancamento(l, lancamentosPorId), origem: { tipo: 'lancamento', id: l.id, valorCentavos: valor } })
    }
  }

  // Cartão: o valor total da fatura, distribuído pelas compras detalhadas; o resto fica sem detalhamento.
  const faturasDoMes = dados.faturas.filter((f) => f.mesReferencia === mes)
  const estados = faturasDoMes.map((f) => estadoDaFatura(f, dados, hoje))
  for (const e of estados) {
    for (const c of dados.compras.filter((c) => c.faturaId === e.fatura.id)) {
      partes.push({
        chave: categoriaDaCompra(c, comprasPorId),
        origem: { tipo: 'compra', id: c.id, faturaId: c.faturaId, valorCentavos: c.valorCentavos },
      })
    }
    if (e.semDetalhamentoCentavos !== 0) {
      partes.push({
        chave: SEM_DETALHAMENTO,
        origem: { tipo: 'fatura_sem_detalhe', faturaId: e.fatura.id, valorCentavos: e.semDetalhamentoCentavos },
      })
    }
  }

  const fatias = new Map<string, FatiaCategoria>()
  for (const { chave, origem } of partes) {
    const f = fatias.get(chave) ?? { chave, nome: nomeDaCategoria(chave, dados), valorCentavos: 0, origens: [] }
    f.valorCentavos += origem.valorCentavos
    f.origens.push(origem)
    fatias.set(chave, f)
  }
  const porCategoria = [...fatias.values()]
    .filter((f) => f.valorCentavos !== 0 || f.origens.length > 0)
    .sort((a, b) => b.valorCentavos - a.valorCentavos)

  const aportesPorCategoria = dados.categoriasInvestimento
    .map((categoria) => {
      const daCategoria = doMes.filter((l) => l.categoriaInvestimentoId === categoria.id)
      return {
        categoria,
        aportesCentavos: soma(daCategoria.filter((l) => l.tipo === 'aporte').map((l) => -l.valorCentavos)),
        retiradasCentavos: soma(daCategoria.filter((l) => l.tipo === 'retirada').map((l) => l.valorCentavos)),
      }
    })
    .filter((a) => a.aportesCentavos > 0 || a.retiradasCentavos > 0)

  const semFatura = pagamentosSemFatura(doMes, dados.pagamentos)
  const motivosParcial = motivosDeMesParcial(mes, hoje, dados, semFatura)

  return {
    mes,
    gastosCentavos: soma(partes.map((p) => p.origem.valorCentavos)),
    porCategoria,
    aportesCentavos: soma(doMes.filter((l) => l.tipo === 'aporte').map((l) => -l.valorCentavos)),
    retiradasCentavos: soma(doMes.filter((l) => l.tipo === 'retirada').map((l) => l.valorCentavos)),
    receitasCentavos: soma(doMes.filter((l) => l.tipo === 'receita').map((l) => l.valorCentavos)),
    aportesPorCategoria,
    faturas: estados,
    aPagarCentavos: soma(estados.map((e) => e.saldoAPagarCentavos)),
    pagamentosSemFatura: semFatura,
    parcial: motivosParcial.length > 0,
    motivosParcial,
  }
}

// ---------- Investimentos ----------

export type ResumoInvestimento = {
  categoria: CategoriaInvestimento
  aportesCentavos: number
  retiradasCentavos: number
  /** saldo: aportes − retiradas · total_pago: soma dos aportes (parcelas) */
  indicadorCentavos: number
  rotuloIndicador: 'Aportes menos retiradas' | 'Total pago'
  quantidadeAportes: number
  porMes: { mes: Mes; aportesCentavos: number; retiradasCentavos: number }[]
}

/** Acumulado por categoria de investimento, até o mês informado (inclusive). Inclui categorias arquivadas. */
export function resumoInvestimentos(dados: Dados, ateMes?: Mes): ResumoInvestimento[] {
  const considerados = dados.lancamentos.filter(
    (l) => (l.tipo === 'aporte' || l.tipo === 'retirada') && (!ateMes || mesDe(l.data) <= ateMes),
  )
  return dados.categoriasInvestimento.map((categoria) => {
    const da = considerados.filter((l) => l.categoriaInvestimentoId === categoria.id)
    const aportes = da.filter((l) => l.tipo === 'aporte')
    const retiradas = da.filter((l) => l.tipo === 'retirada')
    const aportesCentavos = soma(aportes.map((l) => -l.valorCentavos))
    const retiradasCentavos = soma(retiradas.map((l) => l.valorCentavos))
    const meses = [...new Set(da.map((l) => mesDe(l.data)))].sort()
    return {
      categoria,
      aportesCentavos,
      retiradasCentavos,
      indicadorCentavos: categoria.indicador === 'saldo' ? aportesCentavos - retiradasCentavos : aportesCentavos,
      rotuloIndicador: categoria.indicador === 'saldo' ? 'Aportes menos retiradas' : 'Total pago',
      quantidadeAportes: aportes.length,
      porMes: meses.map((mes) => ({
        mes,
        aportesCentavos: soma(aportes.filter((l) => mesDe(l.data) === mes).map((l) => -l.valorCentavos)),
        retiradasCentavos: soma(retiradas.filter((l) => mesDe(l.data) === mes).map((l) => l.valorCentavos)),
      })),
    }
  })
}
