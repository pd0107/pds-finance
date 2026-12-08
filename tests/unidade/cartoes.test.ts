import { describe, expect, it } from 'vitest'
import { resumoDoMes } from '../../src/dominio/calculos'
import { cartoesOrdenados, pagamentosDisponiveis, valorSugeridoDoVinculo, vencimentoSugerido } from '../../src/dominio/cartoes'
import { cenarioDeValidacao, HOJE_EXEMPLO } from '../../src/dominio/exemplo'

describe('cartões e faturas', () => {
  it('vencimento sugerido usa o dia do cartão e respeita meses curtos', () => {
    const c = { id: 'c', apelido: 'Azul', diaVencimento: 31 }
    expect(vencimentoSugerido(c, '2026-11')).toBe('2026-11-30')
    expect(vencimentoSugerido(c, '2027-02')).toBe('2027-02-28')
    expect(vencimentoSugerido({ ...c, diaVencimento: 5 }, '2026-12')).toBe('2026-12-05')
    expect(vencimentoSugerido({ ...c, diaVencimento: null }, '2026-12')).toBeNull()
  })

  it('pagamento totalmente vinculado não aparece como disponível', () => {
    expect(pagamentosDisponiveis(cenarioDeValidacao())).toEqual([])
  })

  it('pagamento sem vínculo aparece com o valor inteiro; vínculo parcial deixa o resto livre', () => {
    const d = cenarioDeValidacao()
    d.pagamentos = []
    expect(pagamentosDisponiveis(d)).toEqual([expect.objectContaining({ pendenteCentavos: 100000 })])
    d.pagamentos = [{ lancamentoId: 'l-pag-fatura', faturaId: 'fat-azul-nov', valorCentavos: 70000 }]
    expect(pagamentosDisponiveis(d)[0].pendenteCentavos).toBe(30000)
  })

  it('valor sugerido ao vincular: o que falta na fatura, limitado ao que sobrou do pagamento', () => {
    expect(valorSugeridoDoVinculo(100000, 100000)).toBe(100000)
    expect(valorSugeridoDoVinculo(100000, 40000)).toBe(40000)
    expect(valorSugeridoDoVinculo(30000, 40000)).toBe(30000)
    expect(valorSugeridoDoVinculo(30000, 0)).toBe(30000) // fatura já paga: sugere o pagamento inteiro
  })

  it('arquivados ficam separados e cada grupo em ordem alfabética', () => {
    const r = cartoesOrdenados([
      { id: '1', apelido: 'Verde', arquivadoEm: '2026-10-01' },
      { id: '2', apelido: 'Roxo' },
      { id: '3', apelido: 'Azul' },
    ])
    expect(r.ativos.map((c) => c.apelido)).toEqual(['Azul', 'Roxo'])
    expect(r.arquivados.map((c) => c.apelido)).toEqual(['Verde'])
  })

  it('cartão arquivado não marca o mês como parcial por falta de fatura', () => {
    const d = cenarioDeValidacao()
    const dez = (arquivado: boolean) => {
      d.cartoes[0].arquivadoEm = arquivado ? '2026-11-30' : null
      return resumoDoMes(d, '2026-12', '2027-01-10').motivosParcial
    }
    expect(dez(false)).toContain('Falta a fatura de Cartão Azul')
    expect(dez(true)).not.toContain('Falta a fatura de Cartão Azul')
  })

  it('cenário de validação: só o total da fatura já fecha 1.200 / 500 / 0', () => {
    const r = resumoDoMes(cenarioDeValidacao(), '2026-11', HOJE_EXEMPLO)
    expect([r.gastosCentavos, r.aportesCentavos, r.aPagarCentavos]).toEqual([120000, 50000, 0])
  })
})
