import { describe, expect, it } from 'vitest'
import {
  A_CLASSIFICAR,
  SEM_DETALHAMENTO,
  estadoDaFatura,
  resumoDoMes,
  resumoInvestimentos,
  type ResumoDoMes,
} from '../../src/dominio/calculos'
import { cenarioDeValidacao, HOJE_EXEMPLO } from '../../src/dominio/exemplo'
import type { Dados } from '../../src/dominio/tipos'

const NOV = '2026-11'
const hoje = HOJE_EXEMPLO

/** { 'Mercado': 20000, ... } para comparar distribuições com facilidade. */
function distribuicao(r: ResumoDoMes): Record<string, number> {
  return Object.fromEntries(r.porCategoria.map((f) => [f.nome, f.valorCentavos]))
}

function conferirSomas(r: ResumoDoMes) {
  for (const f of r.porCategoria) {
    expect(f.origens.reduce((a, o) => a + o.valorCentavos, 0)).toBe(f.valorCentavos)
  }
  expect(r.porCategoria.reduce((a, f) => a + f.valorCentavos, 0)).toBe(r.gastosCentavos)
}

describe('cenário de validação do plano', () => {
  it('mostra R$ 1.200 em gastos, R$ 500 em aportes e R$ 0 a pagar', () => {
    const r = resumoDoMes(cenarioDeValidacao(), NOV, hoje)
    expect(r.gastosCentavos).toBe(120000)
    expect(r.aportesCentavos).toBe(50000)
    expect(r.aPagarCentavos).toBe(0)
    expect(r.faturas[0].situacao).toBe('paga')
    expect(distribuicao(r)).toEqual({ 'Cartão sem detalhamento': 100000, Mercado: 20000 })
    expect(r.pagamentosSemFatura).toEqual([])
    expect(r.parcial).toBe(false)
    conferirSomas(r)
  })

  it('detalhar R$ 700 da fatura muda só a distribuição por categoria', () => {
    const d = cenarioDeValidacao()
    d.compras.push(
      { id: 'c1', faturaId: 'fat-azul-nov', data: '2026-10-20', descricao: 'RESTAURANTE SABOR CASEIRO', valorCentavos: 40000, categoriaId: 'cat-restaurantes' },
      { id: 'c2', faturaId: 'fat-azul-nov', data: '2026-10-25', descricao: 'APP DE TRANSPORTE', valorCentavos: 30000, categoriaId: 'cat-transporte' },
    )
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.gastosCentavos).toBe(120000)
    expect(r.aportesCentavos).toBe(50000)
    expect(r.aPagarCentavos).toBe(0)
    expect(distribuicao(r)).toEqual({
      Restaurantes: 40000,
      'Cartão sem detalhamento': 30000,
      Transporte: 30000,
      Mercado: 20000,
    })
    conferirSomas(r)
  })

  it('com a fatura toda detalhada, "Cartão sem detalhamento" desaparece', () => {
    const d = cenarioDeValidacao()
    d.compras.push({ id: 'c1', faturaId: 'fat-azul-nov', data: '2026-10-20', descricao: 'LOJA', valorCentavos: 100000, categoriaId: 'cat-mercado' })
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.gastosCentavos).toBe(120000)
    expect(r.porCategoria.find((f) => f.chave === SEM_DETALHAMENTO)).toBeUndefined()
  })

  it('compras acima do total da fatura geram alerta, sem mudar o total gasto', () => {
    const d = cenarioDeValidacao()
    d.compras.push({ id: 'c1', faturaId: 'fat-azul-nov', data: '2026-10-20', descricao: 'LOJA', valorCentavos: 110000, categoriaId: 'cat-mercado' })
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.faturas[0].comprasExcedemTotal).toBe(true)
    expect(r.gastosCentavos).toBe(120000)
    conferirSomas(r)
  })
})

describe('faturas e pagamentos', () => {
  const comPagamento = (valores: number[]): Dados => {
    const d = cenarioDeValidacao()
    d.lancamentos = d.lancamentos.filter((l) => l.id !== 'l-pag-fatura')
    d.pagamentos = []
    valores.forEach((v, i) => {
      d.lancamentos.push({ id: `pag-${i}`, data: '2026-11-1' + i, descricaoOriginal: 'PAGAMENTO CARTAO', valorCentavos: -v, tipo: 'pagamento_fatura' })
      d.pagamentos.push({ lancamentoId: `pag-${i}`, faturaId: 'fat-azul-nov', valorCentavos: v })
    })
    return d
  }

  it('pagamento parcial atualiza o saldo a pagar sem mudar o gasto', () => {
    const r = resumoDoMes(comPagamento([40000]), NOV, '2026-11-12')
    expect(r.faturas[0].pagoCentavos).toBe(40000)
    expect(r.aPagarCentavos).toBe(60000)
    expect(r.faturas[0].situacao).toBe('parcial')
    expect(r.gastosCentavos).toBe(120000)
  })

  it('dois pagamentos que completam o total deixam a fatura paga', () => {
    const r = resumoDoMes(comPagamento([40000, 60000]), NOV, hoje)
    expect(r.aPagarCentavos).toBe(0)
    expect(r.faturas[0].situacao).toBe('paga')
    expect(r.gastosCentavos).toBe(120000)
  })

  it('fatura com saldo depois do vencimento fica vencida', () => {
    const d = comPagamento([40000])
    const e = estadoDaFatura(d.faturas[0], d, '2026-11-16')
    expect(e.situacao).toBe('vencida')
    expect(e.saldoAPagarCentavos).toBe(60000)
  })

  it('fatura sem pagamento e no prazo fica em aberto', () => {
    const e = estadoDaFatura(comPagamento([]).faturas[0], comPagamento([]), '2026-11-01')
    expect(e.situacao).toBe('em_aberto')
  })

  it('pagamento no extrato sem fatura cadastrada vira pendência e o mês fica parcial', () => {
    const d = cenarioDeValidacao()
    d.faturas = []
    d.pagamentos = []
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.gastosCentavos).toBe(20000)
    expect(r.pagamentosSemFatura).toEqual([{ lancamentoId: 'l-pag-fatura', data: '2026-11-15', pendenteCentavos: 100000 }])
    expect(r.parcial).toBe(true)
    expect(r.motivosParcial).toContain('R$ 1.000,00 em pagamento de cartão sem fatura cadastrada')
  })
})

describe('estornos: abatem no mês em que aparecem, na categoria da compra original', () => {
  it('estorno na conta em mês diferente da compra', () => {
    const d = cenarioDeValidacao()
    d.importacoes.push({ id: 'imp-out', periodoInicio: '2026-10-01', periodoFim: '2026-10-31' })
    d.lancamentos.push(
      { id: 'compra-out', data: '2026-10-28', descricaoOriginal: 'DEBITO MERCADO', valorCentavos: -15000, tipo: 'despesa', categoriaId: 'cat-mercado' },
      { id: 'estorno-nov', data: '2026-11-03', descricaoOriginal: 'ESTORNO MERCADO', valorCentavos: 15000, tipo: 'estorno', estornoDeId: 'compra-out' },
    )
    const out = resumoDoMes(d, '2026-10', hoje)
    const nov = resumoDoMes(d, NOV, hoje)
    expect(out.gastosCentavos).toBe(15000)
    expect(nov.gastosCentavos).toBe(105000)
    expect(distribuicao(nov).Mercado).toBe(5000)
    conferirSomas(nov)
  })

  it('estorno no cartão, em outra fatura, usa a categoria da compra original', () => {
    const d = cenarioDeValidacao()
    d.faturas.push({ id: 'fat-azul-out', cartaoId: 'cartao-azul', mesReferencia: '2026-10', valorTotalCentavos: 8000 })
    d.compras.push(
      { id: 'tenis', faturaId: 'fat-azul-out', data: '2026-09-20', descricao: 'LOJA DE ESPORTES', valorCentavos: 8000, categoriaId: 'cat-transporte' },
      { id: 'estorno-tenis', faturaId: 'fat-azul-nov', data: '2026-10-22', descricao: 'ESTORNO LOJA DE ESPORTES', valorCentavos: -8000, estornoDeId: 'tenis' },
    )
    const nov = resumoDoMes(d, NOV, hoje)
    expect(nov.gastosCentavos).toBe(120000) // o total da fatura já vem líquido do estorno
    expect(distribuicao(nov).Transporte).toBe(-8000)
    expect(distribuicao(nov)['Cartão sem detalhamento']).toBe(108000)
    conferirSomas(nov)
  })

  it('estorno sem categoria nem compra original vai para "A classificar"', () => {
    const d = cenarioDeValidacao()
    d.lancamentos.push({ id: 'e', data: '2026-11-20', descricaoOriginal: 'ESTORNO DIVERSO', valorCentavos: 3000, tipo: 'estorno' })
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.gastosCentavos).toBe(117000)
    expect(r.porCategoria.find((f) => f.chave === A_CLASSIFICAR)?.valorCentavos).toBe(-3000)
  })
})

describe('o que entra e o que não entra nos gastos', () => {
  it('despesa sem categoria conta no total, em "A classificar"', () => {
    const d = cenarioDeValidacao()
    d.lancamentos.push({ id: 'x', data: '2026-11-21', descricaoOriginal: 'PIX ENVIADO FULANO', valorCentavos: -4500, tipo: 'despesa', formaPagamento: 'pix' })
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.gastosCentavos).toBe(124500)
    expect(distribuicao(r)['A classificar']).toBe(4500)
  })

  it('transferência própria, receita, retirada e aporte ficam fora dos gastos', () => {
    const d = cenarioDeValidacao()
    d.lancamentos.push(
      { id: 't', data: '2026-11-02', descricaoOriginal: 'PIX MINHA OUTRA CONTA', valorCentavos: -30000, tipo: 'transferencia_propria', formaPagamento: 'pix' },
      { id: 'r', data: '2026-11-05', descricaoOriginal: 'SALARIO EMPRESA EXEMPLO', valorCentavos: 500000, tipo: 'receita' },
      { id: 'ret', data: '2026-11-25', descricaoOriginal: 'RESGATE CORRETORA', valorCentavos: 10000, tipo: 'retirada', categoriaInvestimentoId: 'inv-reserva' },
    )
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.gastosCentavos).toBe(120000)
    expect(r.receitasCentavos).toBe(500000)
    expect(r.retiradasCentavos).toBe(10000)
    expect(r.aportesCentavos).toBe(50000)
    expect(r.aportesPorCategoria).toEqual([
      { categoria: expect.objectContaining({ id: 'inv-reserva' }), aportesCentavos: 50000, retiradasCentavos: 10000 },
    ])
  })
})

describe('investimentos', () => {
  const comMovimentos = (): Dados => {
    const d = cenarioDeValidacao()
    d.lancamentos.push(
      { id: 'a2', data: '2026-12-02', descricaoOriginal: 'PIX CORRETORA', valorCentavos: -50000, tipo: 'aporte', categoriaInvestimentoId: 'inv-reserva' },
      { id: 'r1', data: '2026-12-03', descricaoOriginal: 'RESGATE', valorCentavos: 20000, tipo: 'retirada', categoriaInvestimentoId: 'inv-reserva' },
      ...['2026-10-05', '2026-11-05', '2026-12-05'].map((data, i) => ({
        id: `cons-${i}`,
        data,
        descricaoOriginal: 'BOLETO CONSORCIO EXEMPLO',
        valorCentavos: -35000,
        tipo: 'aporte' as const,
        categoriaInvestimentoId: 'inv-consorcio',
      })),
    )
    return d
  }

  it('reserva mostra "Aportes menos retiradas" e consórcio mostra parcelas e "Total pago"', () => {
    const [reserva, consorcio] = resumoInvestimentos(comMovimentos())
    expect(reserva.rotuloIndicador).toBe('Aportes menos retiradas')
    expect(reserva.indicadorCentavos).toBe(80000)
    expect(consorcio.rotuloIndicador).toBe('Total pago')
    expect(consorcio.indicadorCentavos).toBe(105000)
    expect(consorcio.quantidadeAportes).toBe(3)
    expect(consorcio.porMes.map((m) => m.mes)).toEqual(['2026-10', '2026-11', '2026-12'])
  })

  it('acumulado até um mês ignora meses seguintes', () => {
    const [reserva, consorcio] = resumoInvestimentos(comMovimentos(), NOV)
    expect(reserva.indicadorCentavos).toBe(50000)
    expect(consorcio.indicadorCentavos).toBe(70000)
  })

  it('categoria arquivada mantém o histórico', () => {
    const d = comMovimentos()
    d.categoriasInvestimento[1].arquivadaEm = '2026-12-04T00:00:00Z'
    expect(resumoInvestimentos(d)[1].indicadorCentavos).toBe(105000)
  })

  it('arquivar não muda os meses anteriores: aportes e gastos de novembro continuam iguais', () => {
    const antes = resumoDoMes(comMovimentos(), NOV, hoje)
    const d = comMovimentos()
    d.categoriasInvestimento.forEach((c) => (c.arquivadaEm = '2026-12-04T00:00:00Z'))
    const depois = resumoDoMes(d, NOV, hoje)
    expect(depois.aportesCentavos).toBe(antes.aportesCentavos)
    expect(depois.aportesPorCategoria.map((a) => a.aportesCentavos)).toEqual(antes.aportesPorCategoria.map((a) => a.aportesCentavos))
    expect(depois.gastosCentavos).toBe(antes.gastosCentavos)
  })

  it('aportes não alteram os gastos de consumo', () => {
    expect(resumoDoMes(comMovimentos(), NOV, hoje).gastosCentavos).toBe(120000)
  })
})

describe('mês parcial', () => {
  it('extrato que não cobre o mês inteiro', () => {
    const d = cenarioDeValidacao()
    d.importacoes = [{ id: 'i', periodoInicio: '2026-11-01', periodoFim: '2026-11-20' }]
    const r = resumoDoMes(d, NOV, hoje)
    expect(r.motivosParcial).toEqual(['Extrato da conta não cobre 10 dias do mês'])
  })

  it('mês sem nenhum extrato importado', () => {
    const d = cenarioDeValidacao()
    d.importacoes = []
    expect(resumoDoMes(d, NOV, hoje).motivosParcial).toEqual(['Nenhum extrato da conta importado para este mês'])
  })

  it('cartão já acompanhado sem a fatura do mês', () => {
    const d = cenarioDeValidacao()
    d.importacoes.push({ id: 'i2', periodoInicio: '2026-12-01', periodoFim: '2026-12-05' })
    const r = resumoDoMes(d, '2026-12', hoje)
    expect(r.motivosParcial).toEqual(['Mês em andamento', 'Falta a fatura de Cartão Azul'])
  })

  it('meses antes de começar a acompanhar o cartão não cobram a fatura', () => {
    const d = cenarioDeValidacao()
    d.importacoes.push({ id: 'i0', periodoInicio: '2026-10-01', periodoFim: '2026-10-31' })
    expect(resumoDoMes(d, '2026-10', hoje).parcial).toBe(false)
  })

  it('cartão arquivado não gera pendência', () => {
    const d = cenarioDeValidacao()
    d.cartoes[0].arquivadoEm = '2026-12-01T00:00:00Z'
    d.importacoes.push({ id: 'i2', periodoInicio: '2026-12-01', periodoFim: '2026-12-05' })
    expect(resumoDoMes(d, '2026-12', hoje).motivosParcial).toEqual(['Mês em andamento'])
  })
})
