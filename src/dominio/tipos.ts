// Espelho das tabelas do banco (supabase/migrations), com nomes em camelCase.
// Valores em centavos. Datas como 'AAAA-MM-DD'. Meses como 'AAAA-MM'.

export type Mes = string // 'AAAA-MM'
export type Data = string // 'AAAA-MM-DD'

export type TipoLancamento =
  | 'despesa'
  | 'receita'
  | 'transferencia_propria'
  | 'aporte'
  | 'retirada'
  | 'estorno'
  | 'pagamento_fatura'

export type FormaPagamento = 'pix' | 'debito' | 'boleto' | 'ted' | 'tarifa' | 'outro'

export type Categoria = { id: string; nome: string; arquivadaEm?: string | null }

export type CategoriaInvestimento = {
  id: string
  nome: string
  indicador: 'saldo' | 'total_pago'
  arquivadaEm?: string | null
}

export type Cartao = {
  id: string
  apelido: string
  final?: string | null
  diaFechamento?: number | null
  diaVencimento?: number | null
  arquivadoEm?: string | null
}

export type Importacao = {
  id: string
  periodoInicio: Data
  periodoFim: Data
  hashArquivo?: string
  nomeArquivo?: string
  criadoEm?: string
}

/** Movimentação da conta corrente. Sinal do extrato: + entrada, − saída. */
export type Lancamento = {
  id: string
  data: Data
  descricaoOriginal: string
  valorCentavos: number
  tipo: TipoLancamento
  formaPagamento?: FormaPagamento
  categoriaId?: string | null
  categoriaInvestimentoId?: string | null
  recorrenciaId?: string | null
  estornoDeId?: string | null
  /** Extrato de onde veio (null quando digitado à mão). */
  importacaoId?: string | null
  confianca?: 'ok' | 'incerta'
}

export type Fatura = {
  id: string
  cartaoId: string
  mesReferencia: Mes
  vencimento?: Data | null
  valorTotalCentavos: number
}

/** Compra detalhada de uma fatura. + compra, − estorno/crédito. */
export type CompraCartao = {
  id: string
  faturaId: string
  data: Data
  descricao: string
  valorCentavos: number
  categoriaId?: string | null
  recorrenciaId?: string | null
  estornoDeId?: string | null
}

/** Quanto de um pagamento do extrato foi para uma fatura. */
export type PagamentoFatura = { id?: string; lancamentoId: string; faturaId: string; valorCentavos: number }

/** Conta que se repete todo mês (academia, assinatura). Prevista não soma; vinculada a um lançamento, soma. */
export type Recorrencia = {
  id: string
  nome: string
  valorEsperadoCentavos: number
  diaPrevisto: number
  meio: 'conta' | 'cartao'
  cartaoId?: string | null
  categoriaId?: string | null
  ativa: boolean
  /** 'AAAA-MM-DD': antes disso a recorrência não é cobrada. */
  criadoEm: Data
}

/** "Aplicar a futuros": descrição (normalizada) → tipo e categoria sugeridos na próxima importação. */
export type Regra = {
  id: string
  padraoDescricao: string
  tipo?: TipoLancamento | null
  categoriaId?: string | null
  categoriaInvestimentoId?: string | null
}

/** Nome que aparece nas descrições e o que ele é: uma conta sua (transferência própria) ou um investimento. */
export type Favorecido = { id: string; nome: string; papel: 'comum' | 'minha_conta' | 'investimento' }

export type Dados = {
  categorias: Categoria[]
  categoriasInvestimento: CategoriaInvestimento[]
  cartoes: Cartao[]
  importacoes: Importacao[]
  lancamentos: Lancamento[]
  faturas: Fatura[]
  compras: CompraCartao[]
  pagamentos: PagamentoFatura[]
  regras: Regra[]
  favorecidos: Favorecido[]
  recorrencias: Recorrencia[]
}
