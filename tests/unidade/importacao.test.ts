import { describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { diferencaConciliacao, interpretarExtrato, temValor, valoresNaLinha } from '../../src/importacao/generico'
import { extrairCom, hashDoArquivo } from '../../src/importacao/leitor'
import { montarLinhas, pareceEscaneado, removerRepetidas, type ItemTexto } from '../../src/importacao/linhas'
import { importacoesSobrepostas, linhasIniciais, manuaisNoPeriodo, problemaDaLinha, validarRevisao } from '../../src/importacao/revisao'
import { cenarioDeValidacao } from '../../src/dominio/exemplo'
import { extratoFicticio, pdfSemTexto } from '../apoio/gerarPdf'

const HOJE = '2026-12-05'
const buffer = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

async function lerExtrato(bytes: Uint8Array) {
  const { itens, paginas } = await extrairCom(pdfjs as never, buffer(bytes))
  return { itens, paginas, extrato: interpretarExtrato(removerRepetidas(montarLinhas(itens), temValor), HOJE) }
}

describe('valores em formato brasileiro', () => {
  it.each([
    ['1.234,56', 123456],
    ['-1.234,56', -123456],
    ['1.234,56-', -123456],
    ['1.234,56 D', -123456],
    ['50,00 C', 5000],
    ['R$ 15,90', 1590],
    ['- 200,00', -20000],
  ])('%s → %i centavos', (texto, centavos) => {
    expect(valoresNaLinha(texto).map((v) => v.centavos)).toEqual([centavos])
  })

  it('não confunde datas, horários ou números sem centavos com valores', () => {
    expect(valoresNaLinha('10/11 PIX 14:32 DOC 123456')).toEqual([])
    expect(valoresNaLinha('COMPRA CARTAO FINAL 1234')).toEqual([])
  })
})

describe('leitura do PDF fictício (2 páginas)', () => {
  it('reconhece todas as movimentações, com datas, sinais e descrição em duas linhas', async () => {
    const { extrato } = await lerExtrato(extratoFicticio())
    expect(extrato.movimentos.map((m) => [m.data, m.descricao, m.valorCentavos, m.confianca])).toEqual([
      ['2026-11-03', 'PIX RECEBIDO SALARIO EMPRESA', 500000, 'ok'],
      ['2026-11-05', 'DEBITO SUPERMERCADO BOA COMPRA', -20000, 'ok'],
      ['2026-11-08', 'PIX ENVIADO CORRETORA EXEMPLO', -50000, 'ok'],
      ['2026-11-10', 'PAGAMENTO FATURA CARTAO', -100000, 'ok'],
      ['2026-11-12', 'PADARIA BOM PÃO COMPRA NO DEBITO', -1800, 'ok'],
      ['2026-11-12', 'PADARIA BOM PÃO', -1800, 'ok'],
      ['2026-11-20', 'ESTORNO SUPERMERCADO BOA COMPRA', 2000, 'ok'],
      ['2026-11-25', 'TARIFA PACOTE SERVICOS', -4590, 'ok'],
      ['2026-11-28', 'TRANSFERENCIA ILEGIVEL ?', 0, 'incerta'],
    ])
  })

  it('lê período e saldos, e a conciliação dá R$ 0,00', async () => {
    const { extrato } = await lerExtrato(extratoFicticio())
    expect([extrato.periodoInicio, extrato.periodoFim]).toEqual(['2026-11-01', '2026-11-30'])
    expect([extrato.saldoInicialCentavos, extrato.saldoFinalCentavos]).toEqual([200000, 523810])
    expect(diferencaConciliacao(extrato, extrato.movimentos.map((m) => m.valorCentavos))).toBe(0)
  })

  it('uma linha lida errado aparece como diferença na conciliação', async () => {
    const { extrato } = await lerExtrato(extratoFicticio())
    const valores = extrato.movimentos.map((m) => m.valorCentavos)
    valores[1] = -2000 // R$ 20,00 em vez de R$ 200,00
    expect(diferencaConciliacao(extrato, valores)).toBe(18000)
  })

  it('remove cabeçalho, rodapé e numeração de página repetidos', async () => {
    const { itens } = await lerExtrato(extratoFicticio())
    const linhas = removerRepetidas(montarLinhas(itens), temValor)
    // Cabeçalho e rodapé ficam só na primeira página (o cabeçalho traz o período).
    for (const t of ['Central de atendimento', 'Página', 'Agência', 'Período']) {
      expect(linhas.filter((l) => l.texto.includes(t)).map((l) => l.pagina), t).toEqual([1])
    }
  })

  it('PDF sem texto é reconhecido como escaneado', async () => {
    const { itens, paginas } = await extrairCom(pdfjs as never, buffer(pdfSemTexto()))
    expect(pareceEscaneado(itens, paginas)).toBe(true)
    const normal = await extrairCom(pdfjs as never, buffer(extratoFicticio()))
    expect(pareceEscaneado(normal.itens, normal.paginas)).toBe(false)
  })

  it('o mesmo arquivo gera sempre o mesmo hash; outro arquivo, outro hash', async () => {
    const a = await hashDoArquivo(buffer(extratoFicticio()))
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(await hashDoArquivo(buffer(extratoFicticio()))).toBe(a)
    expect(await hashDoArquivo(buffer(pdfSemTexto()))).not.toBe(a)
  })
})

describe('montagem das linhas', () => {
  const item = (texto: string, x: number, y: number, pagina = 1): ItemTexto => ({ texto, x, y, largura: texto.length * 5, pagina })

  it('numeração de página sozinha numa linha é removida', () => {
    const linhas = removerRepetidas(montarLinhas([item('Página 1 de 1', 500, 40), item('05/11 LOJA -1,00', 40, 700)]), temValor)
    expect(linhas.map((l) => l.texto)).toEqual(['05/11 LOJA -1,00'])
  })

  it('agrupa trechos na mesma altura (com pequena variação) e ordena da esquerda para a direita', () => {
    const linhas = montarLinhas([item('-50,00', 400, 700.8), item('05/11', 40, 700), item('MERCADO', 100, 701)])
    expect(linhas.map((l) => l.texto)).toEqual(['05/11 MERCADO -50,00'])
  })

  it('datas sem ano: usa o ano do documento e trata a virada de ano', () => {
    const linhas = montarLinhas([
      item('Período: 20/12/2026 a 10/01/2027', 40, 800),
      item('28/12 LOJA -10,00', 40, 700),
      item('05/01 LOJA -20,00', 40, 685),
    ])
    expect(interpretarExtrato(linhas, HOJE).movimentos.map((m) => m.data)).toEqual(['2026-12-28', '2027-01-05'])
  })

  it('valor sem data herda a data anterior, mas fica para conferir', () => {
    const linhas = montarLinhas([item('05/11 LOJA A -10,00', 40, 700), item('LOJA B -20,00', 100, 685)])
    const [, b] = interpretarExtrato(linhas, HOJE).movimentos
    expect(b).toMatchObject({ data: '2026-11-05', confianca: 'incerta', motivo: 'Data herdada da linha anterior' })
  })
})

describe('revisão antes de confirmar', () => {
  it('sugere despesa para saídas e receita para entradas; linha sem valor começa desmarcada', async () => {
    const { extrato } = await lerExtrato(extratoFicticio())
    const linhas = linhasIniciais(extrato.movimentos)
    expect(linhas[0]).toMatchObject({ tipo: 'receita', incluir: true })
    expect(linhas[1]).toMatchObject({ tipo: 'despesa', incluir: true })
    expect(linhas.at(-1)).toMatchObject({ incluir: false, confianca: 'incerta' })
  })

  it('bloqueia confirmar com linha incluída sem valor ou aporte sem investimento', async () => {
    const { extrato } = await lerExtrato(extratoFicticio())
    const linhas = linhasIniciais(extrato.movimentos)
    expect(validarRevisao(linhas, '2026-11-01', '2026-11-30').ok).toBe(true)

    const comVazia = linhas.map((l, i) => (i === linhas.length - 1 ? { ...l, incluir: true } : l))
    expect(validarRevisao(comVazia, '2026-11-01', '2026-11-30')).toMatchObject({ ok: false })

    const aporte = linhas.map((l, i) => (i === 2 ? { ...l, tipo: 'aporte' as const } : l))
    expect(validarRevisao(aporte, '2026-11-01', '2026-11-30')).toEqual({
      ok: false,
      ordem: aporte[2].ordem,
      erro: '"PIX ENVIADO CORRETORA EXEMPLO": Escolha o investimento (ou crie um em Investimentos) ou mude o tipo da linha.',
    })

    // A linha fica marcada só enquanto tiver problema: corrigida ou desmarcada, volta ao normal.
    expect(problemaDaLinha(aporte[2])).toMatch(/Escolha o investimento/)
    expect(problemaDaLinha({ ...aporte[2], investimentoId: 'inv-1' })).toBeNull()
    expect(problemaDaLinha({ ...aporte[2], incluir: false })).toBeNull()
  })

  it('só grava categoria em despesa/estorno e investimento em aporte/retirada', async () => {
    const { extrato } = await lerExtrato(extratoFicticio())
    const linhas = linhasIniciais(extrato.movimentos).map((l, i) =>
      i === 0 ? { ...l, categoriaId: 'cat-x' } : i === 1 ? { ...l, categoriaId: 'cat-mercado' } : i === 2 ? { ...l, tipo: 'aporte' as const, investimentoId: 'inv-1', categoriaId: 'cat-x' } : l,
    )
    const v = validarRevisao(linhas, '2026-11-01', '2026-11-30')
    if (!v.ok) throw new Error(v.erro)
    expect(v.lancamentos[0]).toMatchObject({ tipo: 'receita', categoriaId: null })
    expect(v.lancamentos[1]).toMatchObject({ categoriaId: 'cat-mercado' })
    expect(v.lancamentos[2]).toMatchObject({ categoriaId: null, categoriaInvestimentoId: 'inv-1' })
    expect(v.lancamentos).toHaveLength(8)
  })

  it('avisa quando o período já foi importado em parte', () => {
    const d = cenarioDeValidacao() // tem extrato de novembro
    expect(importacoesSobrepostas(d, '2026-11-20', '2026-12-10')).toHaveLength(1)
    expect(importacoesSobrepostas(d, '2026-12-01', '2026-12-31')).toHaveLength(0)
  })

  it('avisa sobre lançamentos digitados à mão no período', () => {
    const d = cenarioDeValidacao()
    d.lancamentos.push({ id: 'm', data: '2026-11-21', descricaoOriginal: 'PADARIA', valorCentavos: -1000, tipo: 'despesa' })
    d.lancamentos.forEach((l) => l.id !== 'm' && (l.importacaoId = 'imp-nov'))
    expect(manuaisNoPeriodo(d, '2026-11-01', '2026-11-30').map((l) => l.id)).toEqual(['m'])
  })
})
