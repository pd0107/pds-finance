import { describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pagamentosDisponiveis } from '../../src/dominio/cartoes'
import { resumoDoMes } from '../../src/dominio/calculos'
import { chaveDaDescricao, sugerir, sugerirFatura } from '../../src/dominio/classificacao'
import { cenarioDeValidacao } from '../../src/dominio/exemplo'
import type { Dados } from '../../src/dominio/tipos'
import { interpretarItau } from '../../src/importacao/itau'
import { extrairCom } from '../../src/importacao/leitor'
import { montarLinhas } from '../../src/importacao/linhas'
import { aplicarAsIguais, aplicarSugestoes, linhasIniciais, regrasDaRevisao, validarRevisao, type LinhaRevisao } from '../../src/importacao/revisao'
import { extratoItauFicticio, MOVIMENTOS_FICTICIOS } from '../apoio/itauFicticio'

const HOJE = '2026-12-05'
const buffer = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer
async function revisarItau(dados: Dados, pdf = extratoItauFicticio()) {
  const { itens } = await extrairCom(pdfjs as never, buffer(pdf))
  const linhas = aplicarSugestoes(linhasIniciais(interpretarItau(montarLinhas(itens)).movimentos), dados, HOJE)
  // Aporte sugerido pede a escolha do investimento; nos testes, a reserva de exemplo.
  return linhas.map((l) => (l.tipo === 'aporte' ? { ...l, investimentoId: 'inv-reserva' } : l))
}
const vazio = (): Dados => ({ ...cenarioDeValidacao(), faturas: [], pagamentos: [], lancamentos: [] })
const linha = (ls: LinhaRevisao[], trecho: string) => ls.find((l) => l.descricao.includes(trecho))!

describe('chave da descrição', () => {
  it('ignora acentos, números, datas e pontuação', () => {
    expect(chaveDaDescricao('COMPRA DÉBITO 62.751.035 Eliane dos   Santos')).toBe('COMPRA DEBITO ELIANE DOS SANTOS')
    expect(chaveDaDescricao('MENSALIDADE MENSAL PACOTE NOV/26')).toBe(chaveDaDescricao('MENSALIDADE MENSAL PACOTE DEZ/26'))
    expect(chaveDaDescricao('MP *BARRACADIDI')).toBe('MP BARRACADIDI')
  })
})

describe('aceite: corrigir um Pix para transferência própria com "aplicar a futuros"', () => {
  it('a próxima importação sugere o mesmo tipo para a mesma descrição', async () => {
    const dados = vazio()
    // Primeira importação: o Pix chega como despesa.
    let linhas = await revisarItau(dados)
    const pix = linha(linhas, 'PIX ENVIADO MARIA DE TESTE')
    expect(pix.tipo).toBe('despesa')
    // O usuário corrige e marca "aplicar a futuros".
    linhas = linhas.map((l) => (l.ordem === pix.ordem ? { ...l, tipo: 'transferencia_propria', aplicarFuturos: true } : l))
    const v = validarRevisao(linhas, '2026-11-05', '2026-11-13')
    if (!v.ok) throw new Error(v.erro)
    expect(v.regras).toEqual([{ padraoDescricao: 'PIX ENVIADO MARIA DE TESTE DA SILVA', tipo: 'transferencia_propria', categoriaId: null, categoriaInvestimentoId: null }])

    // Próxima importação (outro mês, outro valor): já vem como transferência própria, pela regra.
    dados.regras = v.regras.map((r, i) => ({ id: `r${i}`, ...r }))
    const proxima = await revisarItau(
      dados,
      extratoItauFicticio({
        inicio: '2026-12-01',
        fim: '2026-12-05',
        semSaldo: [],
        movimentos: [{ data: '2026-12-02', natureza: 'PIX ENVIADO', descricao: 'MARIA DE TESTE DA', descricao2: 'SILVA', valor: -12000 }],
      }),
    )
    expect(proxima[0]).toMatchObject({ tipo: 'transferencia_propria', sugestao: { origem: 'regra' } })
    // Transferência própria não conta nos gastos.
    expect(validarRevisao(proxima, '2026-12-01', '2026-12-05')).toMatchObject({ ok: true })
  })

  it('marcar "aplicar a futuros" repete a classificação nas linhas iguais da mesma revisão', async () => {
    const linhas = (await revisarItau(vazio())).map((l) =>
      l.descricao === 'COMPRA DÉBITO PADARIA BOM PÃO' && l.data === '2026-11-06' ? { ...l, categoriaId: 'cat-restaurantes', aplicarFuturos: true } : l,
    )
    const primeira = linhas.find((l) => l.aplicarFuturos)!
    const depois = aplicarAsIguais(linhas, primeira.ordem)
    expect(depois.filter((l) => l.descricao === 'COMPRA DÉBITO PADARIA BOM PÃO').map((l) => l.categoriaId)).toEqual(['cat-restaurantes', 'cat-restaurantes'])
    expect(regrasDaRevisao(depois)).toHaveLength(1)
  })
})

describe('prioridade das sugestões', () => {
  it('regra salva > conta minha > palavra-chave > nada', () => {
    const d = vazio()
    expect(sugerir('PIX ENVIADO FULANO DE TAL', -1000, d)).toBeNull()
    d.favorecidos = [{ id: 'f1', nome: 'FULANO DE TAL', papel: 'minha_conta' }]
    expect(sugerir('PIX ENVIADO FULANO DE TAL', -1000, d)).toMatchObject({ tipo: 'transferencia_propria', origem: 'minha_conta' })
    expect(sugerir('PIX RECEBIDO FULANO DE TAL', 1000, d)).toMatchObject({ tipo: 'transferencia_propria' })
    d.regras = [{ id: 'r', padraoDescricao: 'PIX ENVIADO FULANO DE TAL', tipo: 'despesa', categoriaId: 'cat-mercado' }]
    expect(sugerir('PIX ENVIADO FULANO DE TAL', -1000, d)).toMatchObject({ tipo: 'despesa', categoriaId: 'cat-mercado', origem: 'regra' })
  })

  it('Pix é só a forma de pagamento: o nome dentro de outro nome não confunde', () => {
    const d = vazio()
    d.favorecidos = [{ id: 'f1', nome: 'ANA', papel: 'minha_conta' }]
    expect(sugerir('PIX ENVIADO JULIANA SOUZA', -1000, d)).toBeNull()
    expect(sugerir('PIX ENVIADO ANA', -1000, d)).toMatchObject({ tipo: 'transferencia_propria' })
  })

  it('favorecido de investimento vira aporte (saída) ou retirada (entrada), com a categoria de mesmo nome', () => {
    const d = vazio()
    d.favorecidos = [{ id: 'f', nome: 'CORRETORA EXEMPLO', papel: 'investimento' }]
    d.categoriasInvestimento.push({ id: 'inv-cor', nome: 'Corretora Exemplo', indicador: 'saldo' })
    expect(sugerir('PIX ENVIADO CORRETORA EXEMPLO', -50000, d)).toMatchObject({ tipo: 'aporte', investimentoId: 'inv-cor' })
    expect(sugerir('TED RECEBIDA CORRETORA EXEMPLO', 50000, d)).toMatchObject({ tipo: 'retirada' })
  })

  it('palavras-chave: tipo pelo texto; categoria só se você tiver uma com aquele nome', () => {
    const d = vazio()
    expect(sugerir('PAGAMENTO DE FATURA FATURA PAGA LOJA TESTE', -43591, d)).toMatchObject({ tipo: 'pagamento_fatura' })
    expect(sugerir('SAÍDA APLICACAO COFRINHOS', -20000, d)).toMatchObject({ tipo: 'aporte' })
    expect(sugerir('COMPRA DÉBITO SUPERMERCADO BOA COMPRA', -2000, d)).toMatchObject({ tipo: 'despesa', categoriaId: 'cat-mercado' })
    d.categorias = d.categorias.filter((c) => c.id !== 'cat-mercado')
    expect(sugerir('COMPRA DÉBITO SUPERMERCADO BOA COMPRA', -2000, d)).toBeNull()
  })

  it('regra com tipo incompatível com o sentido do valor mantém só a categoria', () => {
    const d = vazio()
    d.regras = [{ id: 'r', padraoDescricao: 'LOJA EXEMPLO', tipo: 'despesa', categoriaId: 'cat-mercado' }]
    expect(sugerir('LOJA EXEMPLO', 1000, d)).toMatchObject({ tipo: undefined, categoriaId: 'cat-mercado' })
  })
})

describe('aceite: pagamento de cartão sugere a fatura aberta de valor compatível', () => {
  const comFaturas = () => {
    const d = vazio()
    d.faturas = [
      { id: 'fat-a', cartaoId: 'cartao-azul', mesReferencia: '2026-11', vencimento: '2026-11-15', valorTotalCentavos: 100000 },
      { id: 'fat-b', cartaoId: 'cartao-azul', mesReferencia: '2026-10', vencimento: '2026-10-15', valorTotalCentavos: 43591 },
    ]
    return d
  }

  it('escolhe a fatura cujo saldo é exatamente o valor pago', () => {
    expect(sugerirFatura(comFaturas(), 43591, '2026-11-10', HOJE)?.id).toBe('fat-b')
    expect(sugerirFatura(comFaturas(), 100000, '2026-11-10', HOJE)?.id).toBe('fat-a')
  })

  it('pagamento parcial: a única fatura do mês que comporta o valor; dúvida = nenhuma sugestão', () => {
    const d = comFaturas()
    expect(sugerirFatura(d, 50000, '2026-11-12', HOJE)?.id).toBe('fat-a') // fat-b (R$ 435,91) não comporta R$ 500
    d.faturas.push({ id: 'fat-c', cartaoId: 'cartao-azul', mesReferencia: '2026-11', valorTotalCentavos: 90000 })
    expect(sugerirFatura(d, 50000, '2026-11-12', HOJE)).toBeUndefined()
  })

  it('fatura já paga não é sugerida, e duas linhas iguais na mesma revisão não pegam a mesma fatura', () => {
    const d = comFaturas()
    d.pagamentos = [{ lancamentoId: 'x', faturaId: 'fat-b', valorCentavos: 43591 }]
    expect(sugerirFatura(d, 43591, '2026-11-10', HOJE)?.id).not.toBe('fat-b')
    const reservado = new Map([['fat-a', 100000]])
    expect(sugerirFatura(comFaturas(), 100000, '2026-11-10', HOJE, reservado)).toBeUndefined()
  })

  it('na revisão do extrato, o pagamento de fatura já vem com tipo e fatura sugeridos', async () => {
    const linhas = await revisarItau(comFaturas())
    const pag = linha(linhas, 'PAGAMENTO DE FATURA')
    expect(pag).toMatchObject({ tipo: 'pagamento_fatura', faturaId: 'fat-b' })
    const v = validarRevisao(linhas, '2026-11-05', '2026-11-13')
    if (!v.ok) throw new Error(v.erro)
    expect(v.lancamentos.find((l) => l.tipo === 'pagamento_fatura')).toMatchObject({ faturaId: 'fat-b', valorCentavos: -43591 })
  })
})

describe('aceite: pagamento sem fatura vira pendência', () => {
  it('sem fatura compatível, o pagamento entra sem vínculo, fica fora dos gastos e marca o mês como parcial', async () => {
    const d = vazio()
    const linhas = await revisarItau(d)
    expect(linha(linhas, 'PAGAMENTO DE FATURA')).toMatchObject({ tipo: 'pagamento_fatura', faturaId: '' })
    const v = validarRevisao(linhas, '2026-11-05', '2026-11-13')
    if (!v.ok) throw new Error(v.erro)
    const pagamento = v.lancamentos.find((l) => l.tipo === 'pagamento_fatura')!
    expect(pagamento.faturaId).toBeNull()

    // Depois de salvo:
    d.lancamentos = v.lancamentos.map((l, i) => ({ ...l, id: `l${i}` }))
    expect(pagamentosDisponiveis(d)).toEqual([expect.objectContaining({ pendenteCentavos: 43591 })])
    const r = resumoDoMes(d, '2026-11', HOJE)
    expect(r.motivosParcial).toContain('R$ 435,91 em pagamento de cartão sem fatura cadastrada')
    const gastos = MOVIMENTOS_FICTICIOS.filter((m) => m.valor < 0 && !/FATURA|APLICACAO/.test(m.descricao)).reduce((a, m) => a - m.valor, 0)
    expect(r.gastosCentavos).toBe(gastos)
  })
})
