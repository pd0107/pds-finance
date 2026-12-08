import { FORMAS, TIPOS } from './rotulos'
import type { Dados, Data } from './tipos'

// Backup para você nunca ficar preso ao app:
//  * JSON: todas as tabelas, exatamente como estão no banco (dá para restaurar ou migrar);
//  * CSV: lançamentos e compras do cartão, legíveis no Excel / Google Planilhas (pt-BR: ";" e vírgula decimal).

export const TABELAS_BACKUP = [
  'categoria',
  'categoria_investimento',
  'favorecido',
  'cartao',
  'recorrencia',
  'importacao',
  'lancamento',
  'fatura',
  'compra_cartao',
  'pagamento_fatura',
  'regra',
] as const

export type Backup = {
  app: 'financas'
  versao: 1
  geradoEm: string
  tabelas: Record<(typeof TABELAS_BACKUP)[number], Record<string, unknown>[]>
}

/** Remove o user_id (não serve fora desta conta) e organiza as tabelas na ordem em que podem ser restauradas. */
export function montarBackup(linhas: Record<string, Record<string, unknown>[]>, agora: Date): Backup {
  const tabelas = Object.fromEntries(
    TABELAS_BACKUP.map((t) => [t, (linhas[t] ?? []).map(({ user_id: _u, ...resto }) => resto)]),
  ) as Backup['tabelas']
  return { app: 'financas', versao: 1, geradoEm: agora.toISOString(), tabelas }
}

const BOM = '﻿' // faz o Excel abrir em UTF-8 (acentos corretos)

function celula(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return ''
  const t = String(v)
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
}

/** 123456 → "1234,56"; −500 → "-5,00" (sem separador de milhar, para a planilha entender como número). */
export function valorCsv(centavos: number): string {
  const sinal = centavos < 0 ? '-' : ''
  const abs = Math.abs(centavos)
  return `${sinal}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

const dataBr = (d: Data) => d.split('-').reverse().join('/')

function csv(cabecalho: string[], linhas: (string | number | null | undefined)[][]): string {
  return BOM + [cabecalho, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n'
}

export function csvLancamentos(dados: Dados): string {
  const nome = <T extends { id: string }>(lista: T[], id: string | null | undefined, campo: (x: T) => string) => {
    const x = id ? lista.find((i) => i.id === id) : undefined
    return x ? campo(x) : ''
  }
  const faturasPagas = (lancamentoId: string) =>
    dados.pagamentos
      .filter((p) => p.lancamentoId === lancamentoId)
      .map((p) => {
        const f = dados.faturas.find((x) => x.id === p.faturaId)
        const cartao = f ? nome(dados.cartoes, f.cartaoId, (c) => c.apelido) : ''
        return f ? `${cartao} ${f.mesReferencia}` : ''
      })
      .join(' + ')
  const linhas = [...dados.lancamentos]
    .sort((a, b) => a.data.localeCompare(b.data))
    .map((l) => [
      dataBr(l.data),
      l.descricaoOriginal,
      valorCsv(l.valorCentavos),
      TIPOS[l.tipo].rotulo,
      l.tipo === 'despesa' || l.tipo === 'estorno' ? nome(dados.categorias, l.categoriaId, (c) => c.nome) || 'A classificar' : '',
      l.formaPagamento ? FORMAS[l.formaPagamento] : '',
      nome(dados.categoriasInvestimento, l.categoriaInvestimentoId, (c) => c.nome),
      nome(dados.recorrencias, l.recorrenciaId, (r) => r.nome),
      l.tipo === 'pagamento_fatura' ? faturasPagas(l.id) : '',
      l.importacaoId ? 'Extrato' : 'Manual',
    ])
  return csv(['Data', 'Descrição', 'Valor (R$)', 'Tipo', 'Categoria', 'Forma de pagamento', 'Investimento', 'Recorrência', 'Fatura paga', 'Origem'], linhas)
}

export function csvComprasCartao(dados: Dados): string {
  const linhas = dados.compras
    .map((c) => {
      const f = dados.faturas.find((x) => x.id === c.faturaId)
      return { c, f }
    })
    .sort((a, b) => (a.f?.mesReferencia ?? '').localeCompare(b.f?.mesReferencia ?? '') || a.c.data.localeCompare(b.c.data))
    .map(({ c, f }) => [
      f ? dados.cartoes.find((x) => x.id === f.cartaoId)?.apelido ?? '' : '',
      f?.mesReferencia ?? '',
      dataBr(c.data),
      c.descricao,
      valorCsv(c.valorCentavos),
      dados.categorias.find((x) => x.id === c.categoriaId)?.nome ?? 'A classificar',
    ])
  // Faturas com total sem nenhuma compra também entram, para o CSV bater com os gastos.
  const resumoFaturas = dados.faturas.map((f) => {
    const detalhado = dados.compras.filter((c) => c.faturaId === f.id).reduce((a, c) => a + c.valorCentavos, 0)
    return [dados.cartoes.find((x) => x.id === f.cartaoId)?.apelido ?? '', f.mesReferencia, '', '(sem detalhamento)', valorCsv(f.valorTotalCentavos - detalhado), 'Cartão sem detalhamento']
  })
  return csv(['Cartão', 'Fatura (mês)', 'Data', 'Descrição', 'Valor (R$)', 'Categoria'], [...linhas, ...resumoFaturas.filter((l) => l[4] !== '0,00')])
}

export const nomeDoArquivo = (base: string, ext: string, agora: Date) =>
  `${base}-${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}.${ext}`
