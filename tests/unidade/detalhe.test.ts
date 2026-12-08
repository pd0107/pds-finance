import { describe, expect, it } from 'vitest'
import { resumoDoMes } from '../../src/dominio/calculos'
import { detalheDoTotal } from '../../src/dominio/detalhe'
import { cenarioDeValidacao, HOJE_EXEMPLO } from '../../src/dominio/exemplo'

const somaItens = (itens: { valorCentavos: number }[]) => itens.reduce((a, i) => a + i.valorCentavos, 0)

function cenarioMisto() {
  const d = cenarioDeValidacao()
  d.compras.push({ id: 'c1', faturaId: 'fat-azul-nov', data: '2026-10-20', descricao: 'RESTAURANTE SABOR CASEIRO', valorCentavos: 40000, categoriaId: 'cat-restaurantes' })
  d.lancamentos.push(
    { id: 'x', data: '2026-11-21', descricaoOriginal: 'PIX ENVIADO FULANO', valorCentavos: -4500, tipo: 'despesa' },
    { id: 'e', data: '2026-11-22', descricaoOriginal: 'ESTORNO SUPERMERCADO', valorCentavos: 2000, tipo: 'estorno', categoriaId: 'cat-mercado' },
  )
  return d
}

describe('detalhe de um total (tocar no valor)', () => {
  it('tocar em "Mercado" lista o lançamento de R$ 200 e a soma bate com o total', () => {
    const d = cenarioDeValidacao()
    const r = resumoDoMes(d, '2026-11', HOJE_EXEMPLO)
    const det = detalheDoTotal(d, r, 'categoria:cat-mercado')!
    expect(det.itens).toEqual([
      expect.objectContaining({ titulo: 'DEBITO SUPERMERCADO BOA COMPRA', valorCentavos: 20000, lancamentoId: 'l-mercado' }),
    ])
    expect(det.totalCentavos).toBe(20000)
  })

  it('em todos os totais, a soma dos itens é igual ao valor do cartão', () => {
    const d = cenarioMisto()
    const r = resumoDoMes(d, '2026-11', HOJE_EXEMPLO)
    const vistas = ['gastos', 'aportes', ...r.porCategoria.map((f) => `categoria:${f.chave}`)]
    for (const ver of vistas) {
      const det = detalheDoTotal(d, r, ver)!
      expect(somaItens(det.itens), ver).toBe(det.totalCentavos)
    }
    expect(detalheDoTotal(d, r, 'gastos')!.totalCentavos).toBe(r.gastosCentavos)
    expect(detalheDoTotal(d, r, 'aportes')!.totalCentavos).toBe(50000)
  })

  it('mostra a parte sem detalhamento da fatura e as compras com o cartão de origem', () => {
    const d = cenarioMisto()
    const r = resumoDoMes(d, '2026-11', HOJE_EXEMPLO)
    const semDetalhe = detalheDoTotal(d, r, 'categoria:cartao_sem_detalhamento')!
    expect(semDetalhe.itens).toEqual([
      expect.objectContaining({ titulo: 'Cartão Azul · fatura de novembro de 2026', valorCentavos: 60000 }),
    ])
    const restaurantes = detalheDoTotal(d, r, 'categoria:cat-restaurantes')!
    expect(restaurantes.itens[0].sub).toBe('Restaurantes · Cartão Azul · fatura de novembro de 2026')
  })

  it('estorno aparece com valor negativo dentro da categoria', () => {
    const d = cenarioMisto()
    const r = resumoDoMes(d, '2026-11', HOJE_EXEMPLO)
    const mercado = detalheDoTotal(d, r, 'categoria:cat-mercado')!
    expect(mercado.totalCentavos).toBe(18000)
    expect(mercado.itens.find((i) => i.lancamentoId === 'e')).toEqual(
      expect.objectContaining({ valorCentavos: -2000, sub: 'Estorno · Mercado' }),
    )
  })

  it('categoria inexistente no mês não quebra', () => {
    const d = cenarioDeValidacao()
    expect(detalheDoTotal(d, resumoDoMes(d, '2026-11', HOJE_EXEMPLO), 'categoria:nao-existe')).toBeNull()
  })
})
