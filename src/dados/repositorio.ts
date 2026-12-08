import { supabase } from '../lib/supabase'
import { buscarTodasAsLinhas } from './paginacao'
import type { CompraCartao, Dados, Data, Favorecido, FormaPagamento, Lancamento, Mes, Recorrencia, Regra, TipoLancamento } from '../dominio/tipos'

// Ponte entre o banco (snake_case, meses como dia 1) e o domínio (camelCase, meses 'AAAA-MM').
// O volume de um app pessoal é pequeno, então carregamos tudo de uma vez.

type Linha = Record<string, unknown>

/** Todas as linhas da tabela (em páginas de 1.000). */
const tudo = (tabela: string): Promise<Linha[]> => buscarTodasAsLinhas(supabase, tabela)

const s = (v: unknown) => v as string
const n = (v: unknown) => Number(v)
const opcional = (v: unknown) => (v ?? null) as string | null

export async function carregarDados(): Promise<Dados> {
  const [categorias, categoriasInvestimento, cartoes, importacoes, lancamentos, faturas, compras, pagamentos, regras, favorecidos, recorrencias] =
    await Promise.all([
      tudo('categoria'),
      tudo('categoria_investimento'),
      tudo('cartao'),
      tudo('importacao'),
      tudo('lancamento'),
      tudo('fatura'),
      tudo('compra_cartao'),
      tudo('pagamento_fatura'),
      tudo('regra'),
      tudo('favorecido'),
      tudo('recorrencia'),
    ])
  return {
    categorias: categorias.map((r) => ({ id: s(r.id), nome: s(r.nome), arquivadaEm: opcional(r.arquivada_em) })),
    categoriasInvestimento: categoriasInvestimento.map((r) => ({
      id: s(r.id),
      nome: s(r.nome),
      indicador: r.indicador as 'saldo' | 'total_pago',
      arquivadaEm: opcional(r.arquivada_em),
    })),
    cartoes: cartoes.map((r) => ({
      id: s(r.id),
      apelido: s(r.apelido),
      final: opcional(r.final),
      diaFechamento: r.dia_fechamento == null ? null : n(r.dia_fechamento),
      diaVencimento: r.dia_vencimento == null ? null : n(r.dia_vencimento),
      arquivadoEm: opcional(r.arquivado_em),
    })),
    importacoes: importacoes.map((r) => ({
      id: s(r.id),
      periodoInicio: s(r.periodo_inicio),
      periodoFim: s(r.periodo_fim),
      hashArquivo: s(r.hash_arquivo),
      nomeArquivo: s(r.nome_arquivo),
      criadoEm: s(r.criado_em),
    })),
    lancamentos: lancamentos.map((r) => ({
      id: s(r.id),
      data: s(r.data),
      descricaoOriginal: s(r.descricao_original),
      valorCentavos: n(r.valor_centavos),
      tipo: r.tipo as TipoLancamento,
      formaPagamento: r.forma_pagamento as FormaPagamento,
      categoriaId: opcional(r.categoria_id),
      categoriaInvestimentoId: opcional(r.categoria_investimento_id),
      recorrenciaId: opcional(r.recorrencia_id),
      estornoDeId: opcional(r.estorno_de_id),
      importacaoId: opcional(r.importacao_id),
      confianca: r.confianca as 'ok' | 'incerta',
    })),
    faturas: faturas.map((r) => ({
      id: s(r.id),
      cartaoId: s(r.cartao_id),
      mesReferencia: s(r.mes_referencia).slice(0, 7),
      vencimento: opcional(r.vencimento),
      valorTotalCentavos: n(r.valor_total_centavos),
    })),
    compras: compras.map((r) => ({
      id: s(r.id),
      faturaId: s(r.fatura_id),
      data: s(r.data),
      descricao: s(r.descricao),
      valorCentavos: n(r.valor_centavos),
      categoriaId: opcional(r.categoria_id),
      recorrenciaId: opcional(r.recorrencia_id),
      estornoDeId: opcional(r.estorno_de_id),
    })),
    pagamentos: pagamentos.map((r) => ({
      id: s(r.id),
      lancamentoId: s(r.lancamento_id),
      faturaId: s(r.fatura_id),
      valorCentavos: n(r.valor_centavos),
    })),
    regras: regras
      .filter((r) => r.padrao_descricao)
      .map((r) => ({
        id: s(r.id),
        padraoDescricao: s(r.padrao_descricao),
        tipo: (r.tipo ?? null) as TipoLancamento | null,
        categoriaId: opcional(r.categoria_id),
        categoriaInvestimentoId: opcional(r.categoria_investimento_id),
      })),
    favorecidos: favorecidos.map((r) => ({ id: s(r.id), nome: s(r.nome_normalizado), papel: r.papel as Favorecido['papel'] })),
    recorrencias: recorrencias.map((r) => ({
      id: s(r.id),
      nome: s(r.nome),
      valorEsperadoCentavos: n(r.valor_esperado_centavos),
      diaPrevisto: n(r.dia_previsto),
      meio: r.meio as Recorrencia['meio'],
      cartaoId: opcional(r.cartao_id),
      categoriaId: opcional(r.categoria_id),
      ativa: Boolean(r.ativa),
      criadoEm: s(r.criado_em).slice(0, 10),
    })),
  }
}

export type NovoLancamento = Omit<Lancamento, 'id' | 'recorrenciaId' | 'estornoDeId' | 'importacaoId' | 'confianca'>

function paraBanco(l: NovoLancamento) {
  return {
    data: l.data,
    descricao_original: l.descricaoOriginal.trim(),
    valor_centavos: l.valorCentavos,
    tipo: l.tipo,
    forma_pagamento: l.formaPagamento ?? 'outro',
    categoria_id: l.categoriaId ?? null,
    categoria_investimento_id: l.categoriaInvestimentoId ?? null,
  }
}

export async function criarLancamento(l: NovoLancamento): Promise<string> {
  const { data, error } = await supabase.from('lancamento').insert({ ...paraBanco(l), origem: 'manual' }).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function atualizarLancamento(id: string, l: NovoLancamento) {
  const { error } = await supabase.from('lancamento').update(paraBanco(l)).eq('id', id)
  if (error) throw error
}

export async function excluirLancamento(id: string) {
  const { error } = await supabase.from('lancamento').delete().eq('id', id)
  if (error) throw error
}

export async function criarCategoriaInvestimento(nome: string, indicador: 'saldo' | 'total_pago' = 'saldo'): Promise<string> {
  const { data, error } = await supabase.from('categoria_investimento').insert({ nome: nome.trim(), indicador }).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function atualizarCategoriaInvestimento(id: string, nome: string, indicador: 'saldo' | 'total_pago') {
  const { error } = await supabase.from('categoria_investimento').update({ nome: nome.trim(), indicador }).eq('id', id)
  if (error) throw error
}

/** Arquivar só esconde dos seletores; o histórico continua apontando para a categoria. */
export async function arquivarCategoriaInvestimento(id: string, arquivar: boolean) {
  const { error } = await supabase
    .from('categoria_investimento')
    .update({ arquivada_em: arquivar ? new Date().toISOString() : null })
    .eq('id', id)
  if (error) throw error
}

// ---------- Cartões ----------

export type DadosCartao = { apelido: string; final: string | null; diaFechamento: number | null; diaVencimento: number | null }

const cartaoParaBanco = (c: DadosCartao) => ({
  apelido: c.apelido.trim(),
  final: c.final || null,
  dia_fechamento: c.diaFechamento,
  dia_vencimento: c.diaVencimento,
})

export async function criarCartao(c: DadosCartao) {
  const { error } = await supabase.from('cartao').insert(cartaoParaBanco(c))
  if (error) throw error
}

export async function atualizarCartao(id: string, c: DadosCartao) {
  const { error } = await supabase.from('cartao').update(cartaoParaBanco(c)).eq('id', id)
  if (error) throw error
}

export async function arquivarCartao(id: string, arquivar: boolean) {
  const { error } = await supabase.from('cartao').update({ arquivado_em: arquivar ? new Date().toISOString() : null }).eq('id', id)
  if (error) throw error
}

/** Só é possível excluir um cartão sem faturas; com faturas, o caminho é arquivar. */
export async function excluirCartao(id: string) {
  const { error } = await supabase.from('cartao').delete().eq('id', id)
  if (error) throw error
}

// ---------- Faturas ----------

export type DadosFatura = { cartaoId: string; mesReferencia: Mes; vencimento: Data | null; valorTotalCentavos: number }

const faturaParaBanco = (f: DadosFatura) => ({
  cartao_id: f.cartaoId,
  mes_referencia: `${f.mesReferencia}-01`,
  vencimento: f.vencimento || null,
  valor_total_centavos: f.valorTotalCentavos,
})

export async function criarFatura(f: DadosFatura): Promise<string> {
  const { data, error } = await supabase.from('fatura').insert(faturaParaBanco(f)).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function atualizarFatura(id: string, f: DadosFatura) {
  const { error } = await supabase.from('fatura').update(faturaParaBanco(f)).eq('id', id)
  if (error) throw error
}

/** Apaga a fatura com suas compras e vínculos. Os pagamentos continuam no extrato, sem fatura. */
export async function excluirFatura(id: string) {
  const { error } = await supabase.from('fatura').delete().eq('id', id)
  if (error) throw error
}

// ---------- Compras da fatura ----------

export type DadosCompra = Omit<CompraCartao, 'id' | 'recorrenciaId' | 'estornoDeId'>

const compraParaBanco = (c: DadosCompra) => ({
  fatura_id: c.faturaId,
  data: c.data,
  descricao: c.descricao.trim(),
  valor_centavos: c.valorCentavos,
  categoria_id: c.categoriaId ?? null,
})

export async function criarCompra(c: DadosCompra) {
  const { error } = await supabase.from('compra_cartao').insert(compraParaBanco(c))
  if (error) throw error
}

export async function atualizarCompra(id: string, c: DadosCompra) {
  const { error } = await supabase.from('compra_cartao').update(compraParaBanco(c)).eq('id', id)
  if (error) throw error
}

export async function excluirCompra(id: string) {
  const { error } = await supabase.from('compra_cartao').delete().eq('id', id)
  if (error) throw error
}

// ---------- Pagamentos ↔ faturas ----------

export async function vincularPagamento(lancamentoId: string, faturaId: string, valorCentavos: number) {
  const { error } = await supabase
    .from('pagamento_fatura')
    .insert({ lancamento_id: lancamentoId, fatura_id: faturaId, valor_centavos: valorCentavos })
  if (error) throw error
}

export async function desvincularPagamento(id: string) {
  const { error } = await supabase.from('pagamento_fatura').delete().eq('id', id)
  if (error) throw error
}

/**
 * Registra um pagamento que ainda não está no extrato importado: cria o lançamento
 * "pagamento de fatura" e já o vincula. Se o vínculo falhar, desfaz o lançamento.
 */
export async function registrarPagamento(faturaId: string, data: Data, descricao: string, valorCentavos: number) {
  const id = await criarLancamento({ data, descricaoOriginal: descricao, valorCentavos: -valorCentavos, tipo: 'pagamento_fatura', formaPagamento: 'outro' })
  try {
    await vincularPagamento(id, faturaId, valorCentavos)
  } catch (e) {
    await excluirLancamento(id)
    throw e
  }
}

// ---------- Importação ----------

export type ImportacaoParaSalvar = {
  hashArquivo: string
  nomeArquivo: string
  periodoInicio: Data
  periodoFim: Data
  saldoInicialCentavos: number | null
  saldoFinalCentavos: number | null
}

export type LancamentoImportado = NovoLancamento & { confianca: 'ok' | 'incerta'; faturaId?: string | null }

/** Grava a importação e os lançamentos numa transação só (função confirmar_importacao no banco). */
export async function confirmarImportacao(imp: ImportacaoParaSalvar, lancamentos: LancamentoImportado[]): Promise<string> {
  const { data, error } = await supabase.rpc('confirmar_importacao', {
    p_importacao: {
      hash_arquivo: imp.hashArquivo,
      nome_arquivo: imp.nomeArquivo,
      periodo_inicio: imp.periodoInicio,
      periodo_fim: imp.periodoFim,
      saldo_inicial_centavos: imp.saldoInicialCentavos,
      saldo_final_centavos: imp.saldoFinalCentavos,
    },
    p_lancamentos: lancamentos.map((l) => ({ ...paraBanco(l), confianca: l.confianca, fatura_id: l.faturaId ?? null })),
  })
  if (error) throw error
  return data as string
}

/** Desfaz uma importação: apaga o registro e todos os lançamentos que vieram dela. */
export async function excluirImportacao(id: string) {
  const { error } = await supabase.from('importacao').delete().eq('id', id)
  if (error) throw error
}

// ---------- Regras e favorecidos ----------

export type NovaRegra = Omit<Regra, 'id'>

/** Grava (ou atualiza) regras "aplicar a futuros". Uma por descrição. */
export async function salvarRegras(regras: NovaRegra[]) {
  if (!regras.length) return
  const { error } = await supabase.from('regra').upsert(
    regras.map((r) => ({
      padrao_descricao: r.padraoDescricao,
      tipo: r.tipo ?? null,
      categoria_id: r.categoriaId ?? null,
      categoria_investimento_id: r.categoriaInvestimentoId ?? null,
    })),
    { onConflict: 'user_id,padrao_descricao' },
  )
  if (error) throw error
}

export async function excluirRegra(id: string) {
  const { error } = await supabase.from('regra').delete().eq('id', id)
  if (error) throw error
}

export async function criarFavorecido(nome: string, papel: Favorecido['papel']) {
  const { error } = await supabase.from('favorecido').insert({ nome_normalizado: nome, papel })
  if (error) throw error
}

export async function excluirFavorecido(id: string) {
  const { error } = await supabase.from('favorecido').delete().eq('id', id)
  if (error) throw error
}

// ---------- Recorrências ----------

export type DadosRecorrencia = Omit<Recorrencia, 'id' | 'criadoEm'>

const recorrenciaParaBanco = (r: DadosRecorrencia) => ({
  nome: r.nome.trim(),
  valor_esperado_centavos: r.valorEsperadoCentavos,
  dia_previsto: r.diaPrevisto,
  meio: r.meio,
  cartao_id: r.meio === 'cartao' ? (r.cartaoId ?? null) : null,
  categoria_id: r.categoriaId ?? null,
  ativa: r.ativa,
})

export async function criarRecorrencia(r: DadosRecorrencia) {
  const { error } = await supabase.from('recorrencia').insert(recorrenciaParaBanco(r))
  if (error) throw error
}

export async function atualizarRecorrencia(id: string, r: DadosRecorrencia) {
  const { error } = await supabase.from('recorrencia').update(recorrenciaParaBanco(r)).eq('id', id)
  if (error) throw error
}

/** Apaga a recorrência; os lançamentos vinculados continuam, só perdem o vínculo. */
export async function excluirRecorrencia(id: string) {
  const l = await supabase.from('lancamento').update({ recorrencia_id: null }).eq('recorrencia_id', id)
  if (l.error) throw l.error
  const c = await supabase.from('compra_cartao').update({ recorrencia_id: null }).eq('recorrencia_id', id)
  if (c.error) throw c.error
  const { error } = await supabase.from('recorrencia').delete().eq('id', id)
  if (error) throw error
}

/**
 * Liga (ou desliga, com recorrenciaId null) um lançamento da conta ou uma compra do cartão a uma recorrência.
 * Se o item ainda está "A classificar", recebe a categoria da recorrência.
 */
export async function vincularRecorrencia(
  item: { tipo: 'lancamento' | 'compra'; id: string },
  recorrenciaId: string | null,
  categoriaSeVazia?: string | null,
) {
  const tabela = item.tipo === 'lancamento' ? 'lancamento' : 'compra_cartao'
  const { error } = await supabase.from(tabela).update({ recorrencia_id: recorrenciaId }).eq('id', item.id)
  if (error) throw error
  if (recorrenciaId && categoriaSeVazia) {
    const r = await supabase.from(tabela).update({ categoria_id: categoriaSeVazia }).eq('id', item.id).is('categoria_id', null)
    if (r.error) throw r.error
  }
}

// ---------- Backup ----------

/** Todas as linhas de todas as tabelas do usuário, sem conversão (para o backup em JSON). */
export async function linhasParaBackup(tabelas: readonly string[]): Promise<Record<string, Record<string, unknown>[]>> {
  const resultado = await Promise.all(tabelas.map(async (t) => [t, await tudo(t)] as const))
  return Object.fromEntries(resultado)
}
