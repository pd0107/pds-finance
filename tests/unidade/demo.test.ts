import { describe, expect, it } from 'vitest'
import { criarBancoDemo } from '../../src/demo/bancoDemo'

function memoria() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
const novo = () => criarBancoDemo(memoria(), () => {}, new Date(2026, 11, 7))
const tudo = async (b: ReturnType<typeof novo>, t: string) => (await b.from(t).select()).data as Record<string, any>[]

describe('banco da demonstração', () => {
  it('traz 12 meses de dados fictícios, sem nada no futuro', async () => {
    const l = await tudo(novo(), 'lancamento')
    expect(new Set(l.map((x) => x.data.slice(0, 7))).size).toBe(12)
    expect(l.every((x) => x.data <= '2026-12-07')).toBe(true)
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
