import type { Dados } from './tipos'

// Dados fictícios do cenário de validação (novembro de 2026):
//   * R$ 200,00 de mercado no débito
//   * fatura de R$ 1.000,00 do "Cartão Azul" (ainda sem compras detalhadas)
//   * aporte de R$ 500,00 para a reserva de emergência
//   * pagamento integral da fatura pela conta
// O painel deve mostrar R$ 1.200,00 em gastos, R$ 500,00 em aportes e R$ 0,00 a pagar.

export const HOJE_EXEMPLO = '2026-12-05'

export function cenarioDeValidacao(): Dados {
  return {
    categorias: [
      { id: 'cat-mercado', nome: 'Mercado' },
      { id: 'cat-restaurantes', nome: 'Restaurantes' },
      { id: 'cat-transporte', nome: 'Transporte' },
    ],
    categoriasInvestimento: [
      { id: 'inv-reserva', nome: 'Reserva de emergência', indicador: 'saldo' },
      { id: 'inv-consorcio', nome: 'Consórcio', indicador: 'total_pago' },
    ],
    cartoes: [{ id: 'cartao-azul', apelido: 'Cartão Azul', final: '1234' }],
    importacoes: [{ id: 'imp-nov', periodoInicio: '2026-11-01', periodoFim: '2026-11-30' }],
    lancamentos: [
      {
        id: 'l-mercado',
        data: '2026-11-08',
        descricaoOriginal: 'DEBITO SUPERMERCADO BOA COMPRA',
        valorCentavos: -20000,
        tipo: 'despesa',
        formaPagamento: 'debito',
        categoriaId: 'cat-mercado',
      },
      {
        id: 'l-aporte',
        data: '2026-11-10',
        descricaoOriginal: 'PIX ENVIADO CORRETORA EXEMPLO',
        valorCentavos: -50000,
        tipo: 'aporte',
        formaPagamento: 'pix',
        categoriaInvestimentoId: 'inv-reserva',
      },
      {
        id: 'l-pag-fatura',
        data: '2026-11-15',
        descricaoOriginal: 'PAGAMENTO CARTAO FINAL 1234',
        valorCentavos: -100000,
        tipo: 'pagamento_fatura',
        formaPagamento: 'outro',
      },
    ],
    faturas: [
      { id: 'fat-azul-nov', cartaoId: 'cartao-azul', mesReferencia: '2026-11', vencimento: '2026-11-15', valorTotalCentavos: 100000 },
    ],
    compras: [],
    pagamentos: [{ lancamentoId: 'l-pag-fatura', faturaId: 'fat-azul-nov', valorCentavos: 100000 }],
    regras: [],
    favorecidos: [],
    recorrencias: [],
  }
}
