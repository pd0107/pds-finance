import { describe, expect, it } from 'vitest'
import { compararComAnterior, evolucao, medidorDoMes } from '../../src/dominio/comparacao'
import type { Dados, Lancamento } from '../../src/dominio/tipos'

// Três meses fictícios. Cálculo manual:
//   set/2026: Mercado 300 + Restaurantes 200 + Transporte 100                    = 600
//   out/2026: Mercado 450 − estorno 50 + Restaurantes 150 + Transporte 100       = 650  (extrato só até 20/10 → Parcial)
//   nov/2026: Mercado 380 + Restaurantes 420 + A classificar 90                  = 890
// Novembro × outubro: Restaurantes +270 · Transporte −100 · A classificar +90 · Mercado −20 · total +240.
const HOJE = '2026-12-05'
let n = 0
const desp = (data: string, valor: number, categoriaId: string | null, tipo: Lancamento['tipo'] = 'despesa'): Lancamento => ({
  id: `l${n++}`, data, descricaoOriginal: `COMPRA ${n}`, valorCentavos: tipo === 'estorno' ? valor * 100 : -valor * 100, tipo, categoriaId,
})

function tresMeses(): Dados {
  return {
    categorias: [
      { id: 'mer', nome: 'Mercado' },
      { id: 'res', nome: 'Restaurantes' },
      { id: 'tra', nome: 'Transporte' },
    ],
    categoriasInvestimento: [{ id: 'inv', nome: 'Reserva', indicador: 'saldo' }],
    cartoes: [],
    importacoes: [
      { id: 'i-set', periodoInicio: '2026-09-01', periodoFim: '2026-09-30' },
      { id: 'i-out', periodoInicio: '2026-10-01', periodoFim: '2026-10-20' },
      { id: 'i-nov', periodoInicio: '2026-11-01', periodoFim: '2026-11-30' },
    ],
    lancamentos: [
      desp('2026-09-05', 300, 'mer'), desp('2026-09-10', 200, 'res'), desp('2026-09-15', 100, 'tra'),
      desp('2026-10-03', 450, 'mer'), desp('2026-10-08', 150, 'res'), desp('2026-10-12', 100, 'tra'), desp('2026-10-18', 50, 'mer', 'estorno'),
      desp('2026-11-04', 380, 'mer'), desp('2026-11-09', 420, 'res'), desp('2026-11-20', 90, null),
      { id: 'ap', data: '2026-11-10', descricaoOriginal: 'APLICACAO', valorCentavos: -50000, tipo: 'aporte', categoriaInvestimentoId: 'inv' },
    ],
    faturas: [], compras: [], pagamentos: [], regras: [], favorecidos: [], recorrencias: [],
  }
}

describe('aceite: comparação mensal com 3 meses fictícios', () => {
  it('a evolução bate com o cálculo manual e marca o mês incompleto como Parcial', () => {
    const e = evolucao(tresMeses(), '2026-11', HOJE, 3)
    expect(e.map((p) => [p.mes, p.gastosCentavos, p.parcial])).toEqual([
      ['2026-09', 60000, false],
      ['2026-10', 65000, true],
      ['2026-11', 89000, false],
    ])
    expect(e[1].motivosParcial).toEqual(['Extrato da conta não cobre 11 dias do mês'])
    expect(e[2].aportesCentavos).toBe(50000) // aporte aparece à parte, fora dos gastos
  })

  it('meses antes de começar a usar o app aparecem como "Sem dados", não como gasto zero', () => {
    const e = evolucao(tresMeses(), '2026-11', HOJE, 6)
    expect(e.map((p) => [p.mes, p.semDados])).toEqual([
      ['2026-06', true], ['2026-07', true], ['2026-08', true],
      ['2026-09', false], ['2026-10', false], ['2026-11', false],
    ])
  })

  it('as maiores variações (novembro × outubro) batem com o cálculo manual, maiores primeiro', () => {
    const c = compararComAnterior(tresMeses(), '2026-11', HOJE)
    expect(c.maioresVariacoes.map((v) => [v.nome, v.anteriorCentavos, v.atualCentavos, v.variacaoCentavos])).toEqual([
      ['Restaurantes', 15000, 42000, 27000],
      ['Transporte', 10000, 0, -10000],
      ['A classificar', 0, 9000, 9000],
      ['Mercado', 40000, 38000, -2000],
    ])
    expect(c.variacaoTotalCentavos).toBe(24000)
    expect(c.algumParcial).toBe(true) // outubro está incompleto
  })

  it('outubro × setembro: estorno abate na categoria; meses completos não levam o aviso', () => {
    const d = tresMeses()
    d.importacoes[1].periodoFim = '2026-10-31'
    const c = compararComAnterior(d, '2026-10', HOJE)
    expect(c.maioresVariacoes.map((v) => [v.nome, v.variacaoCentavos])).toEqual([
      ['Mercado', 10000],
      ['Restaurantes', -5000],
    ])
    expect(c.algumParcial).toBe(false)
  })

  it('limita a quantidade de variações e ignora categorias que não mudaram', () => {
    const c = compararComAnterior(tresMeses(), '2026-11', HOJE, 2)
    expect(c.maioresVariacoes.map((v) => v.nome)).toEqual(['Restaurantes', 'Transporte'])
  })
})

describe('medidor do mês (gastos × referência)', () => {
  it('compara com o mês anterior: novembro 890 × outubro 650', () => {
    const m = medidorDoMes(tresMeses(), '2026-11', HOJE, 'anterior')
    expect(m.atualCentavos).toBe(89000)
    expect(m.referenciaCentavos).toBe(65000)
    expect(m.mesesReferencia).toEqual(['2026-10'])
    expect(m.diferencaCentavos).toBe(24000)
    expect(m.variacaoPct).toBe(37) // 240/650 = 36,9%
    expect(m.preenchido).toBe(1) // escala = o maior (novembro)
    expect(m.marcaReferencia).toBeCloseTo(650 / 890)
    expect(m.algumParcial).toBe(true) // outubro é parcial
  })

  it('compara com a média dos meses anteriores que têm dados', () => {
    // Antes de novembro: out 650, set 600, ago sem dados → média de 2 meses = 625.
    const m = medidorDoMes(tresMeses(), '2026-11', HOJE, 'media3')
    expect(m.mesesReferencia).toEqual(['2026-10', '2026-09'])
    expect(m.referenciaCentavos).toBe(62500)
    expect(m.diferencaCentavos).toBe(26500)
  })

  it('gastou menos que a referência: barra parcial e marca no fim', () => {
    const m = medidorDoMes(tresMeses(), '2026-09', HOJE, 'media3')
    expect(m.referenciaCentavos).toBeNull() // nenhum mês com dados antes de setembro
    expect(m.marcaReferencia).toBeNull()
    const o = medidorDoMes(tresMeses(), '2026-10', HOJE, 'anterior')
    expect(o.referenciaCentavos).toBe(60000)
    expect(o.preenchido).toBe(1) // 650 > 600
    const menos = medidorDoMes(tresMeses(), '2026-12', HOJE, 'anterior')
    expect(menos.atualCentavos).toBe(0)
    expect(menos.preenchido).toBe(0)
    expect(menos.marcaReferencia).toBe(1)
    expect(menos.variacaoPct).toBe(-100)
  })
})
