// Tabelas do banco do navegador. Começam vazias: quem abrir o site usa com os próprios dados.

export type Linha = Record<string, unknown>
export type Tabelas = Record<string, Linha[]>

export function tabelasVazias(): Tabelas {
  const nomes = [
    'categoria', 'categoria_investimento', 'favorecido', 'cartao', 'recorrencia', 'importacao',
    'lancamento', 'fatura', 'compra_cartao', 'pagamento_fatura', 'regra',
  ]
  return Object.fromEntries(nomes.map((n) => [n, []]))
}
