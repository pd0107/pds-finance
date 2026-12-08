import { nomeDoMes, ultimoDia } from './dinheiro'
import type { Cartao, Dados, Data, Fatura, Lancamento, Mes } from './tipos'

// Regras da tela de Cartões: funções puras, testadas em tests/unidade/cartoes.test.ts.

const soma = (valores: number[]) => valores.reduce((a, b) => a + b, 0)

/** Vencimento sugerido para a fatura do mês, pelo dia de vencimento do cartão (31 vira o último dia do mês). */
export function vencimentoSugerido(cartao: Cartao, mes: Mes): Data | null {
  if (!cartao.diaVencimento) return null
  const fim = ultimoDia(mes)
  const dia = Math.min(cartao.diaVencimento, Number(fim.slice(8)))
  return `${mes}-${String(dia).padStart(2, '0')}`
}

export function faturaDoMes(dados: Dados, cartaoId: string, mes: Mes): Fatura | undefined {
  return dados.faturas.find((f) => f.cartaoId === cartaoId && f.mesReferencia === mes)
}

export function nomeDaFatura(dados: Dados, fatura: Fatura): string {
  const cartao = dados.cartoes.find((c) => c.id === fatura.cartaoId)?.apelido ?? 'Cartão'
  return `${cartao} · ${nomeDoMes(fatura.mesReferencia)}`
}

export function vinculadoDoLancamento(dados: Dados, lancamentoId: string): number {
  return soma(dados.pagamentos.filter((p) => p.lancamentoId === lancamentoId).map((p) => p.valorCentavos))
}

export type PagamentoDisponivel = { lancamento: Lancamento; pendenteCentavos: number }

/** Pagamentos de cartão do extrato (de qualquer mês) com valor ainda não vinculado a fatura. Mais recentes primeiro. */
export function pagamentosDisponiveis(dados: Dados): PagamentoDisponivel[] {
  return dados.lancamentos
    .filter((l) => l.tipo === 'pagamento_fatura')
    .map((lancamento) => ({ lancamento, pendenteCentavos: -lancamento.valorCentavos - vinculadoDoLancamento(dados, lancamento.id) }))
    .filter((p) => p.pendenteCentavos > 0)
    .sort((a, b) => b.lancamento.data.localeCompare(a.lancamento.data))
}

/** Valor sugerido ao vincular: o que falta pagar na fatura, sem passar do que sobrou do pagamento. */
export function valorSugeridoDoVinculo(pendenteDoPagamento: number, saldoDaFatura: number): number {
  return saldoDaFatura > 0 ? Math.min(pendenteDoPagamento, saldoDaFatura) : pendenteDoPagamento
}

/** Cartões ativos primeiro (por apelido); arquivados por último. */
export function cartoesOrdenados(cartoes: Cartao[]): { ativos: Cartao[]; arquivados: Cartao[] } {
  const porNome = (a: Cartao, b: Cartao) => a.apelido.localeCompare(b.apelido, 'pt-BR')
  return {
    ativos: cartoes.filter((c) => !c.arquivadoEm).sort(porNome),
    arquivados: cartoes.filter((c) => c.arquivadoEm).sort(porNome),
  }
}
