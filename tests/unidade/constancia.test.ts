import { describe, expect, it } from 'vitest'
import { constanciaDeInvestimento, fraseDeIncentivo } from '../../src/dominio/constancia'
import type { Dados, Lancamento } from '../../src/dominio/tipos'

let n = 0
const lanc = (data: string, valor: number, tipo: Lancamento['tipo'] = 'aporte'): Lancamento => ({
  id: `l${n++}`, data, descricaoOriginal: `X ${n}`, valorCentavos: tipo === 'aporte' ? -valor * 100 : valor * 100, tipo, categoriaId: null,
})
const com = (lancamentos: Lancamento[]) =>
  ({ categorias: [], categoriasInvestimento: [], cartoes: [], importacoes: [], lancamentos, faturas: [], compras: [], recorrencias: [], favorecidos: [] }) as unknown as Dados

describe('constanciaDeInvestimento', () => {
  const jan_abr = [lanc('2026-01-10', 100), lanc('2026-02-05', 50), lanc('2026-03-20', 10), lanc('2026-04-02', 80)]

  it('conta meses seguidos com aporte', () => {
    const c = constanciaDeInvestimento(com(jan_abr), '2026-04', '2026-04-20')
    expect(c.sequencia).toBe(4)
    expect(c.proxima).toEqual({ meta: 6, faltam: 2 })
    expect(c.meses.filter((m) => m.naSequencia).map((m) => m.mes)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04'])
    expect(c.meses[4].futuro).toBe(true)
  })

  it('um mês sem aporte quebra a sequência', () => {
    const c = constanciaDeInvestimento(com([...jan_abr.slice(0, 2), lanc('2026-04-02', 80)]), '2026-04', '2026-04-20')
    expect(c.sequencia).toBe(1)
  })

  it('o mês de hoje sem aporte ainda não quebra', () => {
    expect(constanciaDeInvestimento(com(jan_abr), '2026-05', '2026-05-03').sequencia).toBe(4)
  })

  it('depois de parar, mostra a sequência mais recente como encerrada', () => {
    const c = constanciaDeInvestimento(com(jan_abr), '2026-12', '2026-12-03')
    expect(c.sequencia).toBe(4)
    expect(c.emAndamento).toBe(false)
    expect(constanciaDeInvestimento(com(jan_abr), '2026-04', '2026-04-20').emAndamento).toBe(true)
  })

  it('retirada não conta e a sequência atravessa o ano', () => {
    const c = constanciaDeInvestimento(com([lanc('2025-12-01', 10), lanc('2026-01-01', 10), lanc('2026-02-01', 500, 'retirada')]), '2026-01', '2026-02-10')
    expect(c.sequencia).toBe(2)
    expect(c.meses[0].naSequencia).toBe(true)
  })

  it('sem aportes', () => {
    const c = constanciaDeInvestimento(com([]), '2026-04', '2026-04-20')
    expect(c.sequencia).toBe(0)
    expect(c.proxima).toEqual({ meta: 1, faltam: 1 })
  })

  it('marcação manual vale mais que os lançamentos', () => {
    const manuais = new Map([['2026-02', false], ['2026-05', true]])
    const c = constanciaDeInvestimento(com(jan_abr), '2026-05', '2026-05-20', manuais)
    expect(c.sequencia).toBe(3) // mar, abr, mai
    expect(c.meses[4].manual).toBe(true)
    expect(constanciaDeInvestimento(com([]), '2026-03', '2026-12-01', new Map([['2026-01', true], ['2026-02', true], ['2026-03', true]])).sequencia).toBe(3)
  })

  it('tem frase de incentivo para cada fase', () => {
    const frases = [0, 1, 2, 4, 8, 14, 30, 40].map((n) => fraseDeIncentivo(n, true))
    expect(new Set(frases).size).toBe(8)
    expect(fraseDeIncentivo(5, false)).toContain('5 meses')
  })
})
