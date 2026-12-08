import { describe, expect, it } from 'vitest'
import { diaSeguinte, formatarData, formatarReais, lerReais, nomeDoMes, reaisParaCampo, somarMeses, ultimoDia } from '../../src/dominio/dinheiro'

describe('formatos brasileiros', () => {
  it('formata reais', () => {
    expect(formatarReais(123456)).toBe('R$ 1.234,56')
    expect(formatarReais(0)).toBe('R$ 0,00')
    expect(formatarReais(-8000)).toBe('-R$ 80,00')
    expect(formatarReais(123456789)).toBe('R$ 1.234.567,89')
  })

  it('lê valores digitados no formato brasileiro', () => {
    expect(lerReais('1.234,56')).toBe(123456)
    expect(lerReais('R$ 200')).toBe(20000)
    expect(lerReais('200,5')).toBe(20050)
    expect(lerReais('12.50')).toBe(1250)
    expect(lerReais('1.234')).toBe(123400)
    expect(lerReais('1.234.567,89')).toBe(123456789)
    expect(lerReais(' 0,99 ')).toBe(99)
  })

  it('recusa valores inválidos ou zerados', () => {
    for (const t of ['', 'abc', '0', '0,00', '1,234', '12,3,4', '1.23.4']) expect(lerReais(t), t).toBeNull()
  })

  it('prepara valor para edição e soma meses', () => {
    expect(reaisParaCampo(-123456)).toBe('1.234,56')
    expect(somarMeses('2026-01', -1)).toBe('2025-12')
    expect(somarMeses('2026-11', 2)).toBe('2027-01')
  })

  it('formata datas e meses', () => {
    expect(formatarData('2026-11-05')).toBe('05/11/2026')
    expect(nomeDoMes('2026-03')).toBe('março de 2026')
  })

  it('calcula fim de mês e dia seguinte, inclusive em ano bissexto', () => {
    expect(ultimoDia('2028-02')).toBe('2028-02-29')
    expect(ultimoDia('2026-02')).toBe('2026-02-28')
    expect(diaSeguinte('2026-12-31')).toBe('2027-01-01')
  })
})
