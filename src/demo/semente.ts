// Dados 100% FICTÍCIOS da demonstração, gerados em relação à data de quem visita,
// para os gráficos sempre mostrarem os últimos 12 meses. Valores em centavos.

export type Linha = Record<string, unknown>
export type Tabelas = Record<string, Linha[]>

const doisDigitos = (n: number) => String(n).padStart(2, '0')

export function dadosIniciais(hoje: Date): Tabelas {
  const hojeIso = `${hoje.getFullYear()}-${doisDigitos(hoje.getMonth() + 1)}-${doisDigitos(hoje.getDate())}`
  let contador = 0
  const id = () => `00000000-0000-4000-8000-${String(++contador).padStart(12, '0')}`
  const criado = `${hoje.getFullYear() - 1}-01-01T12:00:00.000Z`
  const linha = (campos: Linha): Linha => ({ id: id(), criado_em: criado, ...campos })

  const categorias = Object.fromEntries(
    ['Moradia', 'Mercado', 'Restaurantes', 'Transporte', 'Saúde', 'Lazer', 'Assinaturas'].map((nome) => [nome, linha({ nome, arquivada_em: null })]),
  )
  const reserva = linha({ nome: 'Reserva de emergência', indicador: 'saldo', arquivada_em: null })
  const consorcio = linha({ nome: 'Consórcio', indicador: 'total_pago', arquivada_em: null })
  const cartao = linha({ apelido: 'Cartão Azul', final: '1234', dia_fechamento: 3, dia_vencimento: 10, arquivado_em: null })

  const recorrencia = (nome: string, valor: number, dia: number, meio: 'conta' | 'cartao', categoria: string) =>
    linha({
      nome, valor_esperado_centavos: valor, dia_previsto: dia, meio,
      cartao_id: meio === 'cartao' ? cartao.id : null, categoria_id: categorias[categoria].id, ativa: true,
    })
  const academia = recorrencia('Academia', 11990, 8, 'conta', 'Saúde')
  const streaming = recorrencia('Streaming de filmes', 3990, 15, 'cartao', 'Assinaturas')

  const importacoes: Linha[] = []
  const lancamentos: Linha[] = []
  const faturas: Linha[] = []
  const compras: Linha[] = []
  const pagamentos: Linha[] = []

  // Variação mês a mês (do mais antigo ao atual), só para os gráficos terem desenho.
  const fatores = [0.92, 1.05, 0.88, 1.1, 0.97, 0.9, 1.18, 1.02, 0.95, 1.12, 0.99, 1.08]

  fatores.forEach((fator, i) => {
    const inicio = new Date(hoje.getFullYear(), hoje.getMonth() - (11 - i), 1)
    const mes = `${inicio.getFullYear()}-${doisDigitos(inicio.getMonth() + 1)}`
    const dia = (d: number) => `${mes}-${doisDigitos(d)}`
    const atual = i === 11
    const v = (centavos: number, peso = 1) => Math.round((centavos * (1 + (fator - 1) * peso)) / 10) * 10

    let importacaoId: unknown = null
    if (!atual) {
      const ultimo = new Date(inicio.getFullYear(), inicio.getMonth() + 1, 0).getDate()
      const imp = linha({
        hash_arquivo: (i + 1).toString(16).padStart(64, '0'), nome_arquivo: `extrato-exemplo-${mes}.pdf`,
        periodo_inicio: dia(1), periodo_fim: dia(ultimo), saldo_inicial_centavos: null, saldo_final_centavos: null,
      })
      importacoes.push(imp)
      importacaoId = imp.id
    }

    const lanc = (d: number, descricao: string, valor: number, tipo: string, extra: Linha = {}) => {
      if (dia(d) > hojeIso) return null
      const l = linha({
        data: dia(d), descricao_original: descricao, valor_centavos: valor, tipo, forma_pagamento: 'pix',
        importacao_id: importacaoId, categoria_id: null, favorecido_id: null, recorrencia_id: null,
        categoria_investimento_id: null, estorno_de_id: null, confianca: 'ok', origem: atual ? 'manual' : 'pdf', observacao: null,
        ...extra,
      })
      lancamentos.push(l)
      return l
    }
    const gasto = (d: number, descricao: string, valor: number, categoria: string, extra: Linha = {}) =>
      lanc(d, descricao, -valor, 'despesa', { categoria_id: categorias[categoria].id, ...extra })

    lanc(1, 'SALARIO EMPRESA EXEMPLO', 650000, 'receita', { forma_pagamento: 'ted' })
    gasto(2, 'ALUGUEL IMOBILIARIA EXEMPLO', 180000, 'Moradia', { forma_pagamento: 'boleto' })
    gasto(3, 'SUPERMERCADO BOA COMPRA', v(42300), 'Mercado', { forma_pagamento: 'debito' })
    gasto(4, 'PADARIA PAO QUENTE', v(2850), 'Restaurantes', { forma_pagamento: 'debito' })
    gasto(5, 'ENERGIA ELETRICA EXEMPLO', v(16700, 0.6), 'Moradia', { forma_pagamento: 'boleto' })
    gasto(6, 'POSTO ESTRADA VERDE', v(21000), 'Transporte', { forma_pagamento: 'debito' })
    gasto(8, 'ACADEMIA EXEMPLO', 11990, 'Saúde', { recorrencia_id: academia.id })
    lanc(9, 'APLICACAO RESERVA', -80000, 'aporte', { categoria_investimento_id: reserva.id })
    lanc(10, 'PARCELA CONSORCIO EXEMPLO', -58000, 'aporte', { categoria_investimento_id: consorcio.id, forma_pagamento: 'boleto' })
    gasto(12, 'RESTAURANTE SABOR DA CASA', v(9600, 2), 'Restaurantes')
    gasto(14, 'FARMACIA VIDA', v(6480, 1.5), 'Saúde', { forma_pagamento: 'debito' })
    gasto(17, 'SUPERMERCADO BOA COMPRA', v(38900), 'Mercado', { forma_pagamento: 'debito' })
    gasto(20, 'APP DE TRANSPORTE', v(4720, 2), 'Transporte')
    gasto(23, 'CINEMA CENTRAL', v(7200, 2.5), 'Lazer')

    // Cartão: uma fatura por mês, paga no dia 10 (a do mês atual fica em aberto até lá).
    const itens: [number, string, number, string, unknown?][] = [
      [2, 'LIVRARIA PAGINA UM', v(8990, 2), 'Lazer'],
      [4, 'SUPERMERCADO BOA COMPRA', v(23150), 'Mercado'],
      [6, 'LANCHONETE DA PRACA', v(5460, 1.5), 'Restaurantes'],
      [15, 'STREAMING DE FILMES', 3990, 'Assinaturas', streaming.id],
      [18, 'LOJA DE ROUPAS EXEMPLO', v(19900, 2.5), 'Lazer'],
      [21, 'DELIVERY EXEMPLO', v(7340, 2), 'Restaurantes'],
    ]
    const doMes = itens.filter(([d]) => dia(d) <= hojeIso)
    const total = doMes.reduce((a, [, , valor]) => a + valor, 0)
    if (total === 0) return
    const fatura = linha({ cartao_id: cartao.id, mes_referencia: dia(1), vencimento: dia(10), valor_total_centavos: total })
    faturas.push(fatura)
    for (const [d, descricao, valor, categoria, recorrencia] of doMes)
      compras.push(
        linha({
          fatura_id: fatura.id, data: dia(d), descricao, valor_centavos: valor, categoria_id: categorias[categoria].id,
          recorrencia_id: recorrencia ?? null, estorno_de_id: null,
        }),
      )
    if (!atual) {
      const pago = lanc(10, 'PAGAMENTO CARTAO FINAL 1234', -total, 'pagamento_fatura')
      if (pago) pagamentos.push(linha({ lancamento_id: pago.id, fatura_id: fatura.id, valor_centavos: total }))
    }
  })

  return {
    categoria: Object.values(categorias),
    categoria_investimento: [reserva, consorcio],
    favorecido: [linha({ nome_normalizado: 'corretora exemplo', papel: 'investimento' })],
    cartao: [cartao],
    recorrencia: [academia, streaming],
    importacao: importacoes,
    lancamento: lancamentos,
    fatura: faturas,
    compra_cartao: compras,
    pagamento_fatura: pagamentos,
    regra: [],
  }
}
