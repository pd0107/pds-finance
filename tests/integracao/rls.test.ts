import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { buscarTodasAsLinhas, PAGINA } from '../../src/dados/paginacao'

// Teste de segurança contra o Supabase LOCAL (npx supabase start).
// Cria dois usuários fictícios e confere que ninguém enxerga dados alheios
// e que, sem a senha, nada é liberado.

type Config = { url: string; anon: string; servico: string }

function configLocal(): Config {
  const env = process.env
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY) {
    return { url: env.SUPABASE_URL, anon: env.SUPABASE_ANON_KEY, servico: env.SUPABASE_SERVICE_ROLE_KEY }
  }
  const s = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  return { url: s.API_URL, anon: s.ANON_KEY, servico: s.SERVICE_ROLE_KEY }
}

const cfg = configLocal()
const novoCliente = () =>
  createClient(cfg.url, cfg.anon, { auth: { persistSession: false, autoRefreshToken: false } })
const admin = createClient(cfg.url, cfg.servico, { auth: { persistSession: false, autoRefreshToken: false } })

const TABELAS = [
  'categoria', 'categoria_investimento', 'favorecido', 'cartao', 'recorrencia', 'importacao',
  'lancamento', 'fatura', 'compra_cartao', 'pagamento_fatura', 'regra',
]
const SENHA = `Teste-${randomUUID()}`
const criados: string[] = []

async function criarUsuario(): Promise<string> {
  const email = `teste-${randomUUID().slice(0, 8)}@exemplo.test`
  const { data, error } = await admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true })
  if (error) throw error
  criados.push(data.user.id)
  return email
}

async function entrar(email: string): Promise<SupabaseClient> {
  const c = novoCliente()
  const { error } = await c.auth.signInWithPassword({ email, password: SENHA })
  if (error) throw error
  return c
}

describe('segurança dos dados (senha + RLS)', () => {
  let emailA: string
  let a: SupabaseClient
  let b: SupabaseClient
  let idCategoriaA: string

  beforeAll(async () => {
    emailA = await criarUsuario()
    a = await entrar(emailA)
    b = await entrar(await criarUsuario())
    const { data, error } = await a.from('categoria').insert({ nome: 'Mercado' }).select('id').single()
    if (error) throw error
    idCategoriaA = data.id
  })

  afterAll(async () => {
    for (const id of criados) await admin.auth.admin.deleteUser(id)
  })

  it('com a senha certa, o dono enxerga a própria categoria', async () => {
    const { data, error } = await a.from('categoria').select('nome')
    expect(error).toBeNull()
    expect(data?.map((c) => c.nome)).toEqual(['Mercado'])
  })

  it('com a senha errada, o acesso é negado', async () => {
    const c = novoCliente()
    const { data, error } = await c.auth.signInWithPassword({ email: emailA, password: 'senha-errada-123' })
    expect(error).not.toBeNull()
    expect(data.session).toBeNull()
  })

  it('requisição sem login recebe 0 linhas e não grava', async () => {
    const c = novoCliente()
    const leitura = await c.from('categoria').select('id')
    expect(leitura.data ?? []).toEqual([])
    const escrita = await c.from('categoria').insert({ nome: 'Intrusa' })
    expect(escrita.error).not.toBeNull()
  })

  it('outro usuário recebe 0 linhas e não consegue alterar, apagar nem gravar em nome do dono', async () => {
    const leitura = await b.from('categoria').select('id')
    expect(leitura.error).toBeNull()
    expect(leitura.data).toEqual([])

    const alteracao = await b.from('categoria').update({ nome: 'Hackeado' }).eq('id', idCategoriaA).select()
    expect(alteracao.data ?? []).toEqual([])
    const exclusao = await b.from('categoria').delete().eq('id', idCategoriaA).select()
    expect(exclusao.data ?? []).toEqual([])

    const { data: u } = await a.auth.getUser()
    const intrusa = await b.from('categoria').insert({ nome: 'Intrusa', user_id: u.user!.id })
    expect(intrusa.error).not.toBeNull()

    const conferencia = await a.from('categoria').select('nome').eq('id', idCategoriaA).single()
    expect(conferencia.data?.nome).toBe('Mercado')
  })

  it('toda tabela do banco tem RLS ligado', () => {
    const semRls = execSync(
      `docker exec supabase_db_financas psql -U postgres -tAc "select tablename from pg_tables where schemaname='public' and not rowsecurity"`,
      { encoding: 'utf8' },
    ).trim()
    expect(semRls).toBe('')
  })

  it.each(TABELAS)('sem login, a tabela %s devolve 0 linhas', async (tabela) => {
    const { data } = await novoCliente().from(tabela).select('*')
    expect(data ?? []).toEqual([])
  })

  it('outro usuário não enxerga lançamentos, faturas nem investimentos do dono', async () => {
    const inv = await a.from('categoria_investimento').insert({ nome: 'Reserva de emergência' }).select('id').single()
    expect(inv.error).toBeNull()
    const lanc = await a.from('lancamento').insert({
      data: '2026-11-10', descricao_original: 'PIX CORRETORA', valor_centavos: -50000,
      tipo: 'aporte', categoria_investimento_id: inv.data!.id,
    })
    expect(lanc.error).toBeNull()
    const cartao = await a.from('cartao').insert({ apelido: 'Cartão Azul', final: '1234' }).select('id').single()
    const fatura = await a.from('fatura').insert({
      cartao_id: cartao.data!.id, mes_referencia: '2026-11-01', valor_total_centavos: 100000,
    })
    expect(fatura.error).toBeNull()

    for (const tabela of ['categoria_investimento', 'lancamento', 'cartao', 'fatura']) {
      const { data } = await b.from(tabela).select('id')
      expect(data, tabela).toEqual([])
    }
  })

  it('outro usuário não consegue apontar para uma categoria do dono, mesmo sabendo o id', async () => {
    const { error } = await b.from('lancamento').insert({
      data: '2026-11-10', descricao_original: 'TESTE', valor_centavos: -1000,
      tipo: 'despesa', categoria_id: idCategoriaA,
    })
    expect(error?.code).toBe('23503') // chave estrangeira: a categoria não existe para este usuário
  })

  it('o banco recusa lançamentos com sentido incompatível com o tipo', async () => {
    const despesaPositiva = await a.from('lancamento').insert({
      data: '2026-11-10', descricao_original: 'TESTE', valor_centavos: 1000, tipo: 'despesa',
    })
    expect(despesaPositiva.error?.code).toBe('23514') // regra de sentido do valor
    const aporteSemCategoria = await a.from('lancamento').insert({
      data: '2026-11-10', descricao_original: 'TESTE', valor_centavos: -1000, tipo: 'aporte',
    })
    expect(aporteSemCategoria.error?.code).toBe('23514')
  })

  describe('vínculo entre pagamento e fatura', () => {
    let faturaId: string
    let pagamentoId: string
    let despesaId: string

    beforeAll(async () => {
      const cartao = await a.from('cartao').insert({ apelido: 'Cartão Vínculo' }).select('id').single()
      const fatura = await a.from('fatura')
        .insert({ cartao_id: cartao.data!.id, mes_referencia: '2026-10-01', valor_total_centavos: 100000 })
        .select('id').single()
      if (fatura.error) throw fatura.error
      faturaId = fatura.data.id
      const pag = await a.from('lancamento').insert({
        data: '2026-10-15', descricao_original: 'PAGAMENTO FATURA', valor_centavos: -100000, tipo: 'pagamento_fatura',
      }).select('id').single()
      pagamentoId = pag.data!.id
      const desp = await a.from('lancamento').insert({
        data: '2026-10-15', descricao_original: 'MERCADO', valor_centavos: -5000, tipo: 'despesa',
      }).select('id').single()
      despesaId = desp.data!.id
    })

    it('aceita vincular o pagamento em partes, até o valor pago', async () => {
      const parte1 = await a.from('pagamento_fatura').insert({ lancamento_id: pagamentoId, fatura_id: faturaId, valor_centavos: 60000 })
      expect(parte1.error).toBeNull()
    })

    it('recusa vincular mais do que o pagamento tem', async () => {
      const outraFatura = await a.from('fatura')
        .insert({ cartao_id: (await a.from('cartao').select('id').eq('apelido', 'Cartão Vínculo').single()).data!.id,
          mes_referencia: '2026-09-01', valor_total_centavos: 50000 })
        .select('id').single()
      const { error } = await a.from('pagamento_fatura')
        .insert({ lancamento_id: pagamentoId, fatura_id: outraFatura.data!.id, valor_centavos: 40001 })
      expect(error?.message).toContain('vinculo_excede_pagamento')
    })

    it('recusa vincular um lançamento que não é pagamento de fatura', async () => {
      const { error } = await a.from('pagamento_fatura').insert({ lancamento_id: despesaId, fatura_id: faturaId, valor_centavos: 5000 })
      expect(error?.message).toContain('vinculo_exige_pagamento_fatura')
    })

    it('recusa mudar o tipo ou reduzir abaixo do vinculado um pagamento já vinculado', async () => {
      const tipo = await a.from('lancamento').update({ tipo: 'transferencia_propria' }).eq('id', pagamentoId)
      expect(tipo.error?.message).toContain('lancamento_tem_vinculo')
      const menor = await a.from('lancamento').update({ valor_centavos: -59999 }).eq('id', pagamentoId)
      expect(menor.error?.message).toContain('lancamento_tem_vinculo')
      const ok = await a.from('lancamento').update({ valor_centavos: -60000 }).eq('id', pagamentoId)
      expect(ok.error).toBeNull()
    })

    it('outro usuário não consegue vincular pagamento à fatura do dono', async () => {
      const pagB = await b.from('lancamento').insert({
        data: '2026-10-15', descricao_original: 'PAGAMENTO', valor_centavos: -1000, tipo: 'pagamento_fatura',
      }).select('id').single()
      const { error } = await b.from('pagamento_fatura').insert({ lancamento_id: pagB.data!.id, fatura_id: faturaId, valor_centavos: 1000 })
      expect(error).not.toBeNull()
      const { data } = await a.from('pagamento_fatura').select('id').eq('fatura_id', faturaId)
      expect(data).toHaveLength(1)
    })
  })

  describe('confirmar importação', () => {
    const imp = (hash: string) => ({
      hash_arquivo: hash, nome_arquivo: 'extrato-ficticio.pdf', periodo_inicio: '2026-08-01', periodo_fim: '2026-08-31',
      saldo_inicial_centavos: 100000, saldo_final_centavos: 80000,
    })
    const lanc = (valor: number, tipo = 'despesa') => ({ data: '2026-08-10', descricao_original: 'LOJA EXEMPLO', valor_centavos: valor, tipo })
    const hash = (c: string) => c.repeat(64)

    it('grava a importação e os lançamentos juntos', async () => {
      const { data: id, error } = await a.rpc('confirmar_importacao', { p_importacao: imp(hash('a')), p_lancamentos: [lanc(-15000), lanc(-5000)] })
      expect(error).toBeNull()
      const { data } = await a.from('lancamento').select('valor_centavos, origem').eq('importacao_id', id)
      expect(data).toEqual([{ valor_centavos: -15000, origem: 'pdf' }, { valor_centavos: -5000, origem: 'pdf' }])
    })

    it('o mesmo arquivo (mesmo hash) não entra de novo', async () => {
      const { error } = await a.rpc('confirmar_importacao', { p_importacao: imp(hash('a')), p_lancamentos: [lanc(-100)] })
      expect(error?.message).toContain('importacao_user_id_hash_arquivo_key')
      const { count } = await a.from('importacao').select('id', { count: 'exact', head: true }).eq('hash_arquivo', hash('a'))
      expect(count).toBe(1)
    })

    it('se um lançamento é inválido, nada é gravado', async () => {
      const { error } = await a.rpc('confirmar_importacao', { p_importacao: imp(hash('b')), p_lancamentos: [lanc(-100), lanc(100)] })
      expect(error?.code).toBe('23514')
      const { count } = await a.from('importacao').select('id', { count: 'exact', head: true }).eq('hash_arquivo', hash('b'))
      expect(count).toBe(0)
    })

    it('sem login, a função não pode ser usada', async () => {
      const { error } = await novoCliente().rpc('confirmar_importacao', { p_importacao: imp(hash('c')), p_lancamentos: [] })
      expect(error).not.toBeNull()
    })

    it('outro usuário pode importar o mesmo arquivo na conta dele, sem ver a do dono', async () => {
      const { error } = await b.rpc('confirmar_importacao', { p_importacao: imp(hash('a')), p_lancamentos: [] })
      expect(error).toBeNull()
      const { data } = await b.from('lancamento').select('id').eq('descricao_original', 'LOJA EXEMPLO')
      expect(data).toEqual([])
    })

    it('desfazer a importação apaga os lançamentos dela', async () => {
      const { data: imps } = await a.from('importacao').select('id').eq('hash_arquivo', hash('a')).single()
      await a.from('importacao').delete().eq('id', imps!.id)
      const { count } = await a.from('lancamento').select('id', { count: 'exact', head: true }).eq('importacao_id', imps!.id)
      expect(count).toBe(0)
    })
  })

  describe('classificação: regras e fatura na importação', () => {
    let faturaId: string

    beforeAll(async () => {
      const cartao = await a.from('cartao').insert({ apelido: 'Cartão Etapa 6' }).select('id').single()
      const f = await a.from('fatura')
        .insert({ cartao_id: cartao.data!.id, mes_referencia: '2026-07-01', valor_total_centavos: 43591 })
        .select('id').single()
      faturaId = f.data!.id
    })

    const imp = (hash: string) => ({
      hash_arquivo: hash.repeat(64), nome_arquivo: 'itau-ficticio.pdf', periodo_inicio: '2026-07-01', periodo_fim: '2026-07-31',
      saldo_inicial_centavos: null, saldo_final_centavos: null,
    })

    it('pagamento de fatura importado já sai vinculado à fatura, na mesma transação', async () => {
      const { data: id, error } = await a.rpc('confirmar_importacao', {
        p_importacao: imp('d'),
        p_lancamentos: [{ data: '2026-07-10', descricao_original: 'PAGAMENTO DE FATURA', valor_centavos: -43591, tipo: 'pagamento_fatura', fatura_id: faturaId }],
      })
      expect(error).toBeNull()
      const { data: lanc } = await a.from('lancamento').select('id').eq('importacao_id', id).single()
      const { data: vinc } = await a.from('pagamento_fatura').select('valor_centavos, fatura_id').eq('lancamento_id', lanc!.id)
      expect(vinc).toEqual([{ valor_centavos: 43591, fatura_id: faturaId }])
    })

    it('vínculo inválido (lançamento que não é pagamento de fatura) desfaz a importação inteira', async () => {
      const { error } = await a.rpc('confirmar_importacao', {
        p_importacao: imp('e'),
        p_lancamentos: [{ data: '2026-07-11', descricao_original: 'MERCADO', valor_centavos: -1000, tipo: 'despesa', fatura_id: faturaId }],
      })
      expect(error?.message).toContain('vinculo_exige_pagamento_fatura')
      const { count } = await a.from('importacao').select('id', { count: 'exact', head: true }).eq('hash_arquivo', 'e'.repeat(64))
      expect(count).toBe(0)
    })

    it('"aplicar a futuros" de novo na mesma descrição atualiza a regra em vez de duplicar', async () => {
      const upsert = (tipo: string) =>
        a.from('regra').upsert({ padrao_descricao: 'PIX ENVIADO FULANO DE TAL', tipo }, { onConflict: 'user_id,padrao_descricao' })
      expect((await upsert('despesa')).error).toBeNull()
      expect((await upsert('transferencia_propria')).error).toBeNull()
      const { data } = await a.from('regra').select('tipo').eq('padrao_descricao', 'PIX ENVIADO FULANO DE TAL')
      expect(data).toEqual([{ tipo: 'transferencia_propria' }])
      // Outro usuário pode ter a mesma descrição como regra própria, sem enxergar a do dono.
      const deB = await b.from('regra').upsert({ padrao_descricao: 'PIX ENVIADO FULANO DE TAL', tipo: 'despesa' }, { onConflict: 'user_id,padrao_descricao' })
      expect(deB.error).toBeNull()
      const { data: vistoPorB } = await b.from('regra').select('tipo')
      expect(vistoPorB).toEqual([{ tipo: 'despesa' }])
    })
  })

  it('recorrência: o dono vincula um lançamento; outro usuário não consegue apontar para ela', async () => {
    const rec = await a.from('recorrencia')
      .insert({ nome: 'Academia', valor_esperado_centavos: 12000, dia_previsto: 5, meio: 'conta' }).select('id').single()
    expect(rec.error).toBeNull()
    const lanc = await a.from('lancamento')
      .insert({ data: '2026-06-05', descricao_original: 'PIX ACADEMIA', valor_centavos: -12000, tipo: 'despesa', recorrencia_id: rec.data!.id })
    expect(lanc.error).toBeNull()
    const intruso = await b.from('lancamento')
      .insert({ data: '2026-06-05', descricao_original: 'X', valor_centavos: -100, tipo: 'despesa', recorrencia_id: rec.data!.id })
    expect(intruso.error?.code).toBe('23503')
    const semCartao = await a.from('recorrencia').insert({ nome: 'Streaming', valor_esperado_centavos: 3990, dia_previsto: 10, meio: 'cartao' })
    expect(semCartao.error?.code).toBe('23514') // recorrência no cartão exige o cartão
  })

  it('o app carrega mais de 1.000 linhas (o Supabase corta em 1.000 por consulta)', async () => {
    const c = await entrar(await criarUsuario())
    const linhas = Array.from({ length: PAGINA + 50 }, (_, i) => ({
      data: '2026-05-01', descricao_original: `LINHA ${i}`, valor_centavos: -(i + 1), tipo: 'despesa',
    }))
    for (let i = 0; i < linhas.length; i += 500) {
      const { error } = await c.from('lancamento').insert(linhas.slice(i, i + 500))
      expect(error).toBeNull()
    }
    const simples = await c.from('lancamento').select('id')
    expect(simples.data).toHaveLength(PAGINA) // sem paginação, perderia 50 lançamentos
    const todas = await buscarTodasAsLinhas(c, 'lancamento')
    expect(todas).toHaveLength(PAGINA + 50)
    expect(new Set(todas.map((l) => l.id)).size).toBe(PAGINA + 50)
  })

  it('ninguém consegue criar uma conta nova pelo app', async () => {
    const { data, error } = await novoCliente().auth.signUp({
      email: `intruso-${randomUUID().slice(0, 8)}@exemplo.test`,
      password: SENHA,
    })
    expect(error).not.toBeNull()
    expect(data.user).toBeNull()
  })
})
