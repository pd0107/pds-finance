import { describe, expect, it } from 'vitest'
import { carregarExemplo, criarBancoDemo, vendoExemplo } from '../../src/demo/bancoDemo'
import { dadosExemplo } from '../../src/demo/dadosExemplo'

function memoria() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
const novo = () => criarBancoDemo(memoria(), { inicial: () => dadosExemplo(new Date(2026, 11, 7)) })
const tudo = async (b: ReturnType<typeof novo>, t: string) => (await b.from(t).select()).data as Record<string, any>[]

describe('banco da demonstração', () => {
  it('começa vazio e guarda o que a pessoa cadastrar', async () => {
    const guarda = memoria()
    const b = criarBancoDemo(guarda)
    expect(await tudo(b, 'lancamento')).toEqual([])
    expect(await tudo(b, 'categoria')).toEqual([])
    await b.from('categoria').insert({ nome: 'Mercado' })
    expect((await tudo(criarBancoDemo(guarda), 'categoria')).map((c) => c.nome)).toEqual(['Mercado'])
  })

  it('só apaga tudo com confirmação; duas abas não se sobrescrevem', async () => {
    const guarda = memoria()
    const aba1 = criarBancoDemo(guarda, { confirmarApagar: () => false })
    const aba2 = criarBancoDemo(guarda)
    await aba1.from('categoria').insert({ nome: 'Mercado' })
    await aba2.from('categoria').insert({ nome: 'Lazer' })
    await aba1.auth.signOut()
    expect(await tudo(aba1, 'categoria')).toHaveLength(2)
    await aba2.auth.signOut()
    expect(await tudo(aba1, 'categoria')).toHaveLength(0)
  })

  it('carrega o exemplo só quando está vazio e some ao apagar', async () => {
    const guarda = memoria()
    const b = criarBancoDemo(guarda)
    expect(carregarExemplo(guarda, new Date(2026, 11, 7))).toBe(true)
    expect(vendoExemplo(guarda)).toBe(true)
    expect((await tudo(b, 'lancamento')).length).toBeGreaterThan(100)
    await b.auth.signOut()
    expect(vendoExemplo(guarda)).toBe(false)
    await b.from('categoria').insert({ nome: 'Minha' })
    expect(carregarExemplo(guarda)).toBe(false)
    expect((await tudo(b, 'categoria')).map((c) => c.nome)).toEqual(['Minha'])
  })

  it('recusa nome repetido, sinal errado e vínculo acima do pagamento', async () => {
    const b = novo()
    expect((await b.from('categoria').insert({ nome: ' mercado ' })).error?.code).toBe('23505')
    expect((await b.from('lancamento').insert({ data: '2026-12-01', valor_centavos: 10, tipo: 'despesa' })).error).not.toBeNull()
    const [p] = await tudo(b, 'pagamento_fatura')
    expect((await b.from('pagamento_fatura').update({ valor_centavos: p.valor_centavos + 1 }).eq('id', p.id)).error?.message).toBe('vinculo_excede_pagamento')
  })

  it('exclui em cascata e protege cartão com fatura', async () => {
    const b = novo()
    const [cartao] = await tudo(b, 'cartao')
    expect((await b.from('cartao').delete().eq('id', cartao.id)).error?.code).toBe('23503')
    const [imp] = await tudo(b, 'importacao')
    await b.from('importacao').delete().eq('id', imp.id)
    const l = await tudo(b, 'lancamento')
    expect(l.some((x) => x.importacao_id === imp.id)).toBe(false)
    const ids = new Set(l.map((x) => x.id))
    expect((await tudo(b, 'pagamento_fatura')).every((p) => ids.has(p.lancamento_id))).toBe(true)
  })

  it('importação é tudo ou nada e não aceita o mesmo arquivo duas vezes', async () => {
    const b = novo()
    const imp = { hash_arquivo: 'a'.repeat(64), nome_arquivo: 'x.pdf', periodo_inicio: '2026-12-01', periodo_fim: '2026-12-05' }
    const antes = (await tudo(b, 'importacao')).length
    const ruim = await b.rpc('confirmar_importacao', { p_importacao: imp, p_lancamentos: [{ data: '2026-12-02', valor_centavos: 5, tipo: 'despesa' }] })
    expect(ruim.error).not.toBeNull()
    expect((await tudo(b, 'importacao')).length).toBe(antes)
    const bom = { p_importacao: imp, p_lancamentos: [{ data: '2026-12-02', valor_centavos: -5, tipo: 'despesa' }] }
    expect((await b.rpc('confirmar_importacao', bom)).error).toBeNull()
    expect((await b.rpc('confirmar_importacao', bom)).error?.message).toBe('importacao_user_id_hash_arquivo_key')
  })
})
