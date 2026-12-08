import { describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { diferencaConciliacao } from '../../src/importacao/generico'
import { divergenciasDiarias, ehExtratoItau, interpretarItau } from '../../src/importacao/itau'
import { extrairCom } from '../../src/importacao/leitor'
import { montarLinhas } from '../../src/importacao/linhas'
import { linhasIniciais, marcarDuplicatas } from '../../src/importacao/revisao'
import type { Lancamento } from '../../src/dominio/tipos'
import { extratoFicticio } from '../apoio/gerarPdf'
import { extratoItauFicticio, MOVIMENTOS_FICTICIOS, type MovFicticio } from '../apoio/itauFicticio'

const buffer = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
async function linhasDe(pdf: Uint8Array) {
  const { itens } = await extrairCom(pdfjs as never, buffer(pdf))
  return montarLinhas(itens)
}
const ler = async (pdf: Uint8Array) => interpretarItau(await linhasDe(pdf))

// Gabarito escrito à mão (do mais antigo para o mais recente).
const GABARITO: [string, string, number, string][] = [
  ['2026-11-05', 'PIX RECEBIDO JOAO EXEMPLO', 7700, 'pix'],
  ['2026-11-05', 'MENSALIDADE MENSAL PACOTE NOV/26', -4050, 'outro'],
  ['2026-11-06', 'COMPRA DÉBITO PADARIA BOM PÃO', -1800, 'debito'],
  ['2026-11-06', 'COMPRA DÉBITO PADARIA BOM PÃO', -1800, 'debito'],
  ['2026-11-07', 'PAGAMENTO DE PIX QR CODE MERCADO EXEMPLO COMERCIO LTDA', -8067, 'pix'],
  ['2026-11-07', 'RENDIMENTOS REND PAGO APLIC AUT MAIS', 1, 'outro'],
  ['2026-11-08', 'PIX ENVIADO MARIA DE TESTE DA SILVA', -500, 'pix'],
  ['2026-11-09', 'PIX DEVOLVIDO FULANO DE TAL', -1370, 'pix'],
  ['2026-11-10', 'ENTRADA PAGTO SALÁRIOS', 200000, 'outro'],
  ['2026-11-10', 'PAGAMENTO DE FATURA FATURA PAGA LOJA TESTE', -43591, 'outro'],
  ['2026-11-10', 'SAÍDA APLICACAO COFRINHOS', -20000, 'outro'],
  ['2026-11-11', 'PAGAMENTO DE BOLETO CONSORCIO EXEMPLO', -58360, 'boleto'],
  ['2026-11-11', 'DÉBITO AUTOMÁTICO ENERGIA EXEMPLO', -16743, 'outro'],
  ['2026-11-12', 'PIX AUTOMÁTICO ASSINATURA EXEMPLO', -10340, 'pix'],
  ['2026-11-12', 'COMPRA DÉBITO POSTO EXEMPLO', -5000, 'debito'],
]

describe('extrato do Itaú (réplica fictícia do layout)', () => {
  it('reconhece o layout do Itaú e não confunde com o extrato genérico', async () => {
    expect(ehExtratoItau(await linhasDe(extratoItauFicticio()))).toBe(true)
    expect(ehExtratoItau(await linhasDe(extratoFicticio()))).toBe(false)
  })

  it('100% das movimentações batem com o gabarito (sem os lançamentos futuros)', async () => {
    const e = await ler(extratoItauFicticio())
    expect(e.movimentos.map((m) => [m.data, m.descricao, m.valorCentavos, m.formaPagamento])).toEqual(GABARITO)
    expect(e.movimentos.every((m) => m.confianca === 'ok')).toBe(true)
    expect(e.movimentos.some((m) => /AGENDAMENTO|FUTURO/.test(m.descricao))).toBe(false)
  })

  it('conciliação dá R$ 0,00 no total e em todos os dias com saldo, inclusive o fim de semana somado na segunda', async () => {
    const e = await ler(extratoItauFicticio())
    expect([e.periodoInicio, e.periodoFim]).toEqual(['2026-11-05', '2026-11-13'])
    expect(e.saldoInicialCentavos).toBe(150000)
    expect(diferencaConciliacao(e, e.movimentos.map((m) => m.valorCentavos))).toBe(0)
    expect(e.blocos.map((b) => b.data)).toEqual(['2026-11-12', '2026-11-11', '2026-11-10', '2026-11-07', '2026-11-06', '2026-11-05', '2026-11-04'])
    const segunda = e.blocos.find((b) => b.data === '2026-11-10')!
    expect(segunda.ordens).toHaveLength(5) // 3 do dia 10 + sábado + domingo
    expect(divergenciasDiarias(e.blocos, new Map(e.movimentos.map((m) => [m.ordem, m.valorCentavos])))).toEqual([])
  })

  it('uma linha alterada de propósito deixa os lançamentos daquele dia como incertos', async () => {
    const alterados: MovFicticio[] = MOVIMENTOS_FICTICIOS.map((m) => (m.descricao === 'CONSORCIO EXEMPLO' ? { ...m, valorImpresso: -53860 } : m))
    const e = await ler(extratoItauFicticio({ movimentos: alterados }))
    const incertos = e.movimentos.filter((m) => m.confianca === 'incerta')
    expect(incertos.map((m) => m.descricao)).toEqual(['PAGAMENTO DE BOLETO CONSORCIO EXEMPLO', 'DÉBITO AUTOMÁTICO ENERGIA EXEMPLO'])
    expect(incertos[0].motivo).toBe('Saldo de 11/11 não bate (diferença de 45,00)')
    expect(e.movimentos.filter((m) => m.confianca === 'ok')).toHaveLength(13)

    // Corrigir o valor na revisão faz a divergência sumir.
    const valores = new Map(e.movimentos.map((m) => [m.ordem, m.valorCentavos]))
    expect(divergenciasDiarias(e.blocos, valores)).toEqual([expect.objectContaining({ data: '2026-11-11', diferencaCentavos: 4500 })])
    const consorcio = e.movimentos.find((m) => m.descricao.includes('CONSORCIO'))!
    valores.set(consorcio.ordem, -58360)
    expect(divergenciasDiarias(e.blocos, valores)).toEqual([])
  })
})

describe('repetidos entre extratos sobrepostos', () => {
  const comoLancamentos = (movs: { data: string; descricao: string; valorCentavos: number }[]): Lancamento[] =>
    movs.map((m, i) => ({ id: `l${i}`, data: m.data, descricaoOriginal: m.descricao, valorCentavos: m.valorCentavos, tipo: 'despesa' }))

  it('extrato que cobre dias já importados marca só os repetidos; os dias novos entram', async () => {
    const primeiro = await ler(extratoItauFicticio({ fim: '2026-11-10', movimentos: MOVIMENTOS_FICTICIOS.filter((m) => m.data <= '2026-11-10') }))
    const segundo = await ler(extratoItauFicticio({ inicio: '2026-11-10', saldoAnterior: 129614, movimentos: MOVIMENTOS_FICTICIOS.filter((m) => m.data >= '2026-11-10') }))
    expect(diferencaConciliacao(segundo, segundo.movimentos.map((m) => m.valorCentavos))).toBe(0)

    const linhas = marcarDuplicatas(linhasIniciais(segundo.movimentos), comoLancamentos(primeiro.movimentos))
    expect(linhas.filter((l) => l.duplicata).map((l) => l.descricao)).toEqual([
      'ENTRADA PAGTO SALÁRIOS',
      'PAGAMENTO DE FATURA FATURA PAGA LOJA TESTE',
      'SAÍDA APLICACAO COFRINHOS',
    ])
    expect(linhas.filter((l) => l.duplicata).every((l) => !l.incluir)).toBe(true)
    expect(linhas.filter((l) => !l.duplicata)).toHaveLength(4)
  })

  it('duas compras iguais no mesmo dia, num extrato novo, são preservadas', async () => {
    const e = await ler(extratoItauFicticio())
    const linhas = marcarDuplicatas(linhasIniciais(e.movimentos), [])
    expect(linhas.filter((l) => l.descricao === 'COMPRA DÉBITO PADARIA BOM PÃO' && l.incluir)).toHaveLength(2)
  })

  it('compara quantidades: app com 2 ocorrências e extrato com 3 → 2 repetidas e 1 nova', () => {
    const mov = (ordem: number) => ({ ordem, data: '2026-11-10', descricao: 'Padaria Bom Pão', valorCentavos: -1800, confianca: 'ok' as const, pagina: 1 })
    const existentes = comoLancamentos([
      { data: '2026-11-10', descricao: 'PADARIA BOM PAO', valorCentavos: -1800 },
      { data: '2026-11-10', descricao: 'padaria  bom pão', valorCentavos: -1800 },
      { data: '2026-11-11', descricao: 'PADARIA BOM PAO', valorCentavos: -1800 }, // outro dia: não conta
    ])
    const linhas = marcarDuplicatas(linhasIniciais([mov(0), mov(1), mov(2)]), existentes)
    expect(linhas.map((l) => [l.duplicata, l.incluir])).toEqual([[true, false], [true, false], [false, true]])
  })
})

// Conferência opcional contra um extrato REAL, que nunca entra no projeto:
//   AMOSTRA_ITAU="/caminho/extrato.pdf" npm test
// Imprime só se passou; não mostra valores.
describe.skipIf(!process.env.AMOSTRA_ITAU)('amostra real (local)', () => {
  it('todas as linhas com data e valor viram movimentos e o saldo bate todos os dias', async () => {
    const { readFileSync } = await import('node:fs')
    const linhas = await linhasDe(new Uint8Array(readFileSync(process.env.AMOSTRA_ITAU!)))
    let secao = ''
    let esperadas = 0
    for (const l of linhas) {
      if (l.texto === 'Lançamentos futuros') secao = 'f'
      else if (l.texto === 'Lançamentos') secao = 'l'
      else if (l.texto.startsWith('Posição consolidada')) secao = 'x'
      else if (secao === 'l' && /^\d{2}\/\d{2}\/\d{4}$/.test(l.celulas[0]?.texto ?? '') && l.celulas.some((c) => c.x > 400 && c.x < 490 && /\d,\d{2}$/.test(c.texto))) esperadas++
    }
    const e = interpretarItau(linhas)
    expect(e.movimentos.length).toBe(esperadas)
    expect(divergenciasDiarias(e.blocos, new Map(e.movimentos.map((m) => [m.ordem, m.valorCentavos])))).toEqual([])
    expect(diferencaConciliacao(e, e.movimentos.map((m) => m.valorCentavos))).toBe(0)
  })
})
