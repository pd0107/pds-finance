import { mesDe, nomeDoMes } from './dinheiro'
import type { Origem, ResumoDoMes } from './calculos'
import type { Dados, Data } from './tipos'

// O que o app mostra ao tocar num total: os itens que o compõem. A soma dos itens é igual ao total.

export type ItemDetalhe = {
  chave: string
  data: Data | null
  titulo: string
  sub: string
  valorCentavos: number
  /** Presente quando o item é um lançamento da conta (pode ser editado). */
  lancamentoId?: string
  /** Presente quando o item vem de uma fatura de cartão (abre a fatura). */
  faturaId?: string
}

export type Detalhe = { titulo: string; totalCentavos: number; itens: ItemDetalhe[] }

function itemDaOrigem(o: Origem, nomeCategoria: string, dados: Dados): ItemDetalhe {
  if (o.tipo === 'lancamento') {
    const l = dados.lancamentos.find((x) => x.id === o.id)!
    const sub = l.tipo === 'estorno' ? `Estorno · ${nomeCategoria}` : nomeCategoria
    return { chave: `l:${o.id}`, data: l.data, titulo: l.descricaoOriginal, sub, valorCentavos: o.valorCentavos, lancamentoId: l.id }
  }
  const fatura = dados.faturas.find((f) => f.id === o.faturaId)!
  const cartao = dados.cartoes.find((c) => c.id === fatura.cartaoId)?.apelido ?? 'Cartão'
  const daFatura = `${cartao} · fatura de ${nomeDoMes(fatura.mesReferencia)}`
  if (o.tipo === 'compra') {
    const c = dados.compras.find((x) => x.id === o.id)!
    return { chave: `c:${o.id}`, data: c.data, titulo: c.descricao, sub: `${nomeCategoria} · ${daFatura}`, valorCentavos: o.valorCentavos, faturaId: fatura.id }
  }
  return {
    chave: `f:${o.faturaId}`,
    data: null,
    titulo: daFatura,
    sub: 'Parte da fatura ainda sem compras detalhadas',
    valorCentavos: o.valorCentavos,
    faturaId: fatura.id,
  }
}

const porData = (a: ItemDetalhe, b: ItemDetalhe) => (b.data ?? '').localeCompare(a.data ?? '')

/** ver: 'gastos' | 'aportes' | 'categoria:<chave>' */
export function detalheDoTotal(dados: Dados, r: ResumoDoMes, ver: string): Detalhe | null {
  if (ver === 'gastos') {
    const itens = r.porCategoria.flatMap((f) => f.origens.map((o) => itemDaOrigem(o, f.nome, dados))).sort(porData)
    return { titulo: `Gastos de ${nomeDoMes(r.mes)}`, totalCentavos: r.gastosCentavos, itens }
  }
  if (ver === 'aportes') {
    const itens = dados.lancamentos
      .filter((l) => l.tipo === 'aporte' && mesDe(l.data) === r.mes)
      .map((l) => ({
        chave: `l:${l.id}`,
        data: l.data,
        titulo: l.descricaoOriginal,
        sub: dados.categoriasInvestimento.find((c) => c.id === l.categoriaInvestimentoId)?.nome ?? 'Investimento',
        valorCentavos: -l.valorCentavos,
        lancamentoId: l.id,
      }))
      .sort(porData)
    return { titulo: `Aportes de ${nomeDoMes(r.mes)}`, totalCentavos: r.aportesCentavos, itens }
  }
  if (ver.startsWith('categoria:')) {
    const chave = ver.slice('categoria:'.length)
    const fatia = r.porCategoria.find((f) => f.chave === chave)
    if (!fatia) return null
    const itens = fatia.origens.map((o) => itemDaOrigem(o, fatia.nome, dados)).sort(porData)
    return { titulo: `${fatia.nome} · ${nomeDoMes(r.mes)}`, totalCentavos: fatia.valorCentavos, itens }
  }
  return null
}
