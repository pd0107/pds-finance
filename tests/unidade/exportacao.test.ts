import { describe, expect, it } from 'vitest'
import { resumoDoMes } from '../../src/dominio/calculos'
import { cenarioDeValidacao, HOJE_EXEMPLO } from '../../src/dominio/exemplo'
import { csvComprasCartao, csvLancamentos, montarBackup, nomeDoArquivo, TABELAS_BACKUP, valorCsv } from '../../src/dominio/exportacao'

const linhasCsv = (t: string) => t.replace(/^﻿/, '').trim().split('\r\n').map((l) => l.split(';'))

describe('backup em JSON', () => {
  it('traz todas as tabelas, na ordem de restauração, sem o user_id', () => {
    const b = montarBackup({ lancamento: [{ id: 'x', user_id: 'u', valor_centavos: -100 }] }, new Date('2026-12-05T12:00:00Z'))
    expect(Object.keys(b.tabelas)).toEqual([...TABELAS_BACKUP])
    expect(b.tabelas.lancamento).toEqual([{ id: 'x', valor_centavos: -100 }])
    expect(b.tabelas.categoria).toEqual([])
    expect(b).toMatchObject({ app: 'financas', versao: 1, geradoEm: '2026-12-05T12:00:00.000Z' })
  })
})

describe('CSV', () => {
  it('valores sem milhar e com vírgula decimal, para a planilha entender como número', () => {
    expect(valorCsv(123456)).toBe('1234,56')
    expect(valorCsv(-500)).toBe('-5,00')
    expect(valorCsv(7)).toBe('0,07')
  })

  it('lançamentos: BOM para o Excel, ";" como separador, datas dd/mm/aaaa, fatura paga e origem', () => {
    const t = csvLancamentos(cenarioDeValidacao())
    expect(t.startsWith('﻿')).toBe(true)
    const [cab, ...linhas] = linhasCsv(t)
    expect(cab).toEqual(['Data', 'Descrição', 'Valor (R$)', 'Tipo', 'Categoria', 'Forma de pagamento', 'Investimento', 'Recorrência', 'Fatura paga', 'Origem'])
    expect(linhas).toHaveLength(3)
    expect(linhas.find((l) => l[1] === 'DEBITO SUPERMERCADO BOA COMPRA')).toEqual(
      expect.arrayContaining(['-200,00', 'Despesa', 'Mercado']),
    )
    expect(linhas.find((l) => l[3] === 'Pagamento de fatura')![8]).toBe('Cartão Azul 2026-11')
    expect(linhas.find((l) => l[3] === 'Aporte em investimento')![6]).toBe('Reserva de emergência')
  })

  it('protege textos com ";" e aspas', () => {
    const d = cenarioDeValidacao()
    d.lancamentos[0].descricaoOriginal = 'LOJA "BOA"; FILIAL'
    expect(csvLancamentos(d)).toContain('"LOJA ""BOA""; FILIAL"')
  })

  it('compras do cartão + parte sem detalhamento somam o total das faturas (batem com os gastos)', () => {
    const d = cenarioDeValidacao()
    d.compras.push({ id: 'c1', faturaId: 'fat-azul-nov', data: '2026-10-20', descricao: 'RESTAURANTE', valorCentavos: 40000, categoriaId: 'cat-restaurantes' })
    const [, ...linhas] = linhasCsv(csvComprasCartao(d))
    const soma = linhas.reduce((a, l) => a + Math.round(Number(l[4].replace(',', '.')) * 100), 0)
    expect(soma).toBe(100000)
    expect(soma + 20000).toBe(resumoDoMes(d, '2026-11', HOJE_EXEMPLO).gastosCentavos) // + mercado na conta
  })

  it('nome do arquivo com a data', () => {
    expect(nomeDoArquivo('financas-backup', 'json', new Date(2026, 11, 5))).toBe('financas-backup-2026-12-05.json')
  })
})
