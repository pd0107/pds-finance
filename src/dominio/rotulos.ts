import type { FormaPagamento, TipoLancamento } from './tipos'

type InfoTipo = { rotulo: string; sentido: 'saida' | 'entrada' | 'livre'; ajuda: string }

export const TIPOS: Record<TipoLancamento, InfoTipo> = {
  despesa: { rotulo: 'Despesa', sentido: 'saida', ajuda: 'Conta nos gastos do mês.' },
  receita: { rotulo: 'Receita', sentido: 'entrada', ajuda: 'Dinheiro que entrou (salário, venda…). Não conta nos gastos.' },
  transferencia_propria: {
    rotulo: 'Transferência entre minhas contas',
    sentido: 'livre',
    ajuda: 'Dinheiro que só mudou de conta. Não conta nos gastos.',
  },
  aporte: { rotulo: 'Aporte em investimento', sentido: 'saida', ajuda: 'Vai para Investimentos, não para os gastos.' },
  retirada: { rotulo: 'Retirada de investimento', sentido: 'entrada', ajuda: 'Abate do acumulado do investimento.' },
  estorno: { rotulo: 'Estorno', sentido: 'entrada', ajuda: 'Abate dos gastos do mês, na categoria escolhida.' },
  pagamento_fatura: {
    rotulo: 'Pagamento de fatura',
    sentido: 'saida',
    ajuda: 'Não conta nos gastos: o gasto já entra pela fatura do cartão.',
  },
}

export const ORDEM_TIPOS = Object.keys(TIPOS) as TipoLancamento[]

export const FORMAS: Record<FormaPagamento, string> = {
  pix: 'Pix',
  debito: 'Débito',
  boleto: 'Boleto',
  ted: 'TED/DOC',
  tarifa: 'Tarifa',
  outro: 'Outro',
}

export const SITUACOES = {
  paga: 'Paga',
  parcial: 'Parcialmente paga',
  em_aberto: 'Em aberto',
  vencida: 'Vencida',
} as const
