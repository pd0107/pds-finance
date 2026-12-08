import { describe, expect, it } from 'vitest'
import { resumoDoMes } from '../../src/dominio/calculos'
import { cenarioDeValidacao, HOJE_EXEMPLO } from '../../src/dominio/exemplo'
import { FILTROS_PADRAO, filtrar, itensDoMes, totais } from '../../src/dominio/gastosDoDia'
import { candidatosParaVincular, dataPrevista, estadoDasRecorrencias, resumoRecorrencias } from '../../src/dominio/recorrencias'
import type { Dados, Recorrencia } from '../../src/dominio/tipos'

const DEZ = '2026-12'
const academia: Recorrencia = {
  id: 'rec-academia', nome: 'Academia', valorEsperadoCentavos: 12000, diaPrevisto: 5, meio: 'conta',
  categoriaId: null, ativa: true, criadoEm: '2026-12-01',
}
const comAcademia = (): Dados => {
  const d = cenarioDeValidacao()
  d.recorrencias = [{ ...academia }]
  d.lancamentos.push({ id: 'l-padaria', data: '2026-12-02', descricaoOriginal: 'PADARIA', valorCentavos: -1500, tipo: 'despesa' })
  return d
}
const pagamentoAcademia = { id: 'l-acad', data: '2026-12-05', descricaoOriginal: 'PIX ENVIADO ACADEMIA FORMA', valorCentavos: -12000, tipo: 'despesa' as const }

describe('aceite: academia de R$ 120,00 prevista para o dia 5', () => {
  it('antes do lançamento aparece como "Prevista" e não soma', () => {
    const d = comAcademia()
    const [e] = estadoDasRecorrencias(d, DEZ, '2026-12-03')
    expect(e).toMatchObject({ situacao: 'prevista', dataPrevista: '2026-12-05', valorQueSomaCentavos: 0 })
    expect(resumoRecorrencias([e])).toEqual({ confirmadasCentavos: 0, previstasCentavos: 12000, naoApareceram: 0 })

    const itens = itensDoMes(d, DEZ, '2026-12-03')
    const prevista = itens.find((i) => i.titulo === 'Academia')!
    expect(prevista).toMatchObject({ situacaoRecorrencia: 'prevista', gastoCentavos: 0 })
    expect(totais(itens).gastosCentavos).toBe(resumoDoMes(d, DEZ, '2026-12-03').gastosCentavos)
    expect(totais(itens).previstasCentavos).toBe(12000)
  })

  it('depois de vincular ao lançamento, ela soma (como confirmada)', () => {
    const d = comAcademia()
    d.lancamentos.push({ ...pagamentoAcademia })
    // O lançamento aparece como o candidato mais provável.
    expect(candidatosParaVincular(d, d.recorrencias[0], DEZ)[0]).toMatchObject({ id: 'l-acad', motivo: 'Mesmo valor' })

    d.lancamentos.find((l) => l.id === 'l-acad')!.recorrenciaId = 'rec-academia'
    const [e] = estadoDasRecorrencias(d, DEZ, '2026-12-06')
    expect(e).toMatchObject({ situacao: 'confirmada', valorQueSomaCentavos: 12000 })
    expect(resumoRecorrencias([e])).toMatchObject({ confirmadasCentavos: 12000, previstasCentavos: 0 })
    // Na lista, a linha "prevista" some e fica o lançamento real.
    const itens = itensDoMes(d, DEZ, '2026-12-06')
    expect(itens.filter((i) => i.recorrenciaId === 'rec-academia').map((i) => [i.titulo, i.gastoCentavos])).toEqual([['PIX ENVIADO ACADEMIA FORMA', 12000]])
  })

  it('o filtro "Recorrentes" mostra só ela', () => {
    const d = comAcademia()
    const antes = filtrar(itensDoMes(d, DEZ, '2026-12-03'), { ...FILTROS_PADRAO, recorrentes: true })
    expect(antes.map((i) => i.titulo)).toEqual(['Academia'])
    d.lancamentos.push({ ...pagamentoAcademia, recorrenciaId: 'rec-academia' })
    const depois = filtrar(itensDoMes(d, DEZ, '2026-12-06'), { ...FILTROS_PADRAO, recorrentes: true })
    expect(depois.map((i) => i.titulo)).toEqual(['PIX ENVIADO ACADEMIA FORMA'])
  })
})

describe('recorrências: outras regras', () => {
  it('passado o dia sem lançamento vinculado, vira "Não apareceu" (e continua sem somar)', () => {
    const [e] = estadoDasRecorrencias(comAcademia(), DEZ, '2026-12-10')
    expect(e).toMatchObject({ situacao: 'nao_apareceu', valorQueSomaCentavos: 0 })
  })

  it('não cobra meses antes de ser criada nem recorrência inativa', () => {
    const d = comAcademia()
    expect(estadoDasRecorrencias(d, '2026-11', HOJE_EXEMPLO)).toEqual([])
    d.recorrencias[0].ativa = false
    expect(estadoDasRecorrencias(d, DEZ, '2026-12-03')).toEqual([])
  })

  it('inativa com lançamento vinculado no mês continua aparecendo como confirmada', () => {
    const d = comAcademia()
    d.recorrencias[0].ativa = false
    d.lancamentos.push({ ...pagamentoAcademia, recorrenciaId: 'rec-academia' })
    expect(estadoDasRecorrencias(d, DEZ, '2026-12-06').map((e) => e.situacao)).toEqual(['confirmada'])
  })

  it('dia 31 vira o último dia em meses curtos', () => {
    expect(dataPrevista({ diaPrevisto: 31 }, '2027-02')).toBe('2027-02-28')
  })

  it('recorrência no cartão: vale a compra da fatura do mês de referência', () => {
    const d = cenarioDeValidacao()
    d.recorrencias = [{ ...academia, id: 'rec-stream', nome: 'Streaming', valorEsperadoCentavos: 3990, meio: 'cartao', cartaoId: 'cartao-azul', criadoEm: '2026-10-01' }]
    d.compras.push({ id: 'c-stream', faturaId: 'fat-azul-nov', data: '2026-10-28', descricao: 'STREAMING EXEMPLO', valorCentavos: 3990 })
    expect(candidatosParaVincular(d, d.recorrencias[0], '2026-11')[0]).toMatchObject({ tipo: 'compra', id: 'c-stream' })
    d.compras.at(-1)!.recorrenciaId = 'rec-stream'
    expect(estadoDasRecorrencias(d, '2026-11', HOJE_EXEMPLO)[0]).toMatchObject({ situacao: 'confirmada', valorQueSomaCentavos: 3990 })
  })
})

describe('lista de gastos do dia a dia', () => {
  it('a soma da lista é igual aos gastos da Visão geral (conta, compras do cartão e parte sem detalhamento)', () => {
    const d = cenarioDeValidacao()
    d.compras.push({ id: 'c1', faturaId: 'fat-azul-nov', data: '2026-10-20', descricao: 'RESTAURANTE', valorCentavos: 40000, categoriaId: 'cat-restaurantes' })
    const itens = itensDoMes(d, '2026-11', HOJE_EXEMPLO)
    expect(totais(itens).gastosCentavos).toBe(120000)
    expect(totais(filtrar(itens, { ...FILTROS_PADRAO, mostrar: 'gastos' })).gastosCentavos).toBe(120000)
    expect(itens.map((i) => i.titulo)).toEqual(expect.arrayContaining(['RESTAURANTE', 'Cartão Azul · fatura de novembro de 2026']))
  })

  it('filtros: fora dos gastos, categoria, forma de pagamento e busca', () => {
    const d = cenarioDeValidacao()
    d.lancamentos[0].formaPagamento = 'debito'
    const itens = itensDoMes(d, '2026-11', HOJE_EXEMPLO)
    const fora = filtrar(itens, { ...FILTROS_PADRAO, mostrar: 'fora' })
    expect(fora.map((i) => i.lancamento?.tipo).sort()).toEqual(['aporte', 'pagamento_fatura'])
    expect(totais(fora).gastosCentavos).toBe(0)
    expect(filtrar(itens, { ...FILTROS_PADRAO, categoria: 'cat-mercado' }).map((i) => i.titulo)).toEqual(['DEBITO SUPERMERCADO BOA COMPRA'])
    expect(filtrar(itens, { ...FILTROS_PADRAO, forma: 'cartao' })).toHaveLength(1)
    expect(filtrar(itens, { ...FILTROS_PADRAO, forma: 'debito' })).toHaveLength(1)
    expect(filtrar(itens, { ...FILTROS_PADRAO, busca: 'supermercado' })).toHaveLength(1)
    expect(filtrar(itens, { ...FILTROS_PADRAO, busca: 'boa compra' })[0].titulo).toBe('DEBITO SUPERMERCADO BOA COMPRA')
  })
})
