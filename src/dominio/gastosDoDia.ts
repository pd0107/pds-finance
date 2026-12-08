import { A_CLASSIFICAR, resumoDoMes, SEM_DETALHAMENTO } from './calculos'
import { mesDe, nomeDoMes } from './dinheiro'
import { estadoDasRecorrencias, type SituacaoRecorrencia } from './recorrencias'
import { FORMAS, TIPOS } from './rotulos'
import type { Dados, Data, FormaPagamento, Lancamento, Mes } from './tipos'

// Lista "Gastos do dia a dia": tudo o que aconteceu no mês, num formato só.
// Os itens que contam nos gastos vêm das mesmas origens do total da Visão geral, então a soma bate.

export type FormaItem = FormaPagamento | 'cartao'

export type ItemDoDia = {
  chave: string
  data: Data
  titulo: string
  sub: string
  /** Quanto entra nos gastos (positivo = gasto, negativo = estorno). 0 para o que fica fora. */
  gastoCentavos: number
  /** Valor como aparece na conta (+ entrada, − saída), para o que não é gasto. */
  valorContaCentavos: number
  contaNosGastos: boolean
  categoria: string // id da categoria, A_CLASSIFICAR, SEM_DETALHAMENTO ou '' (fora dos gastos)
  forma: FormaItem
  recorrenciaId?: string
  /** Recorrência ainda sem lançamento: aparece na lista, mas não soma. */
  situacaoRecorrencia?: SituacaoRecorrencia
  lancamento?: Lancamento
  faturaId?: string
  descricaoBusca: string
}

export type Filtros = {
  mostrar: 'tudo' | 'gastos' | 'fora'
  categoria: string // '' = todas
  forma: '' | FormaItem
  recorrentes: boolean
  busca: string
}

export const FILTROS_PADRAO: Filtros = { mostrar: 'tudo', categoria: '', forma: '', recorrentes: false, busca: '' }

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

export function itensDoMes(dados: Dados, mes: Mes, hoje: Data): ItemDoDia[] {
  const r = resumoDoMes(dados, mes, hoje)
  const nomeRec = (id?: string | null) => dados.recorrencias.find((x) => x.id === id)?.nome
  const itens: ItemDoDia[] = []

  // 1. O que conta nos gastos (mesmas origens do total do mês).
  for (const fatia of r.porCategoria) {
    for (const o of fatia.origens) {
      if (o.tipo === 'lancamento') {
        const l = dados.lancamentos.find((x) => x.id === o.id)!
        const rec = nomeRec(l.recorrenciaId)
        itens.push({
          chave: `l:${l.id}`,
          data: l.data,
          titulo: l.descricaoOriginal,
          sub: [l.tipo === 'estorno' ? 'Estorno' : null, fatia.nome, l.formaPagamento && l.formaPagamento !== 'outro' ? FORMAS[l.formaPagamento] : null, rec ? `Recorrente: ${rec}` : null]
            .filter(Boolean)
            .join(' · '),
          gastoCentavos: o.valorCentavos,
          valorContaCentavos: l.valorCentavos,
          contaNosGastos: true,
          categoria: fatia.chave,
          forma: l.formaPagamento ?? 'outro',
          recorrenciaId: l.recorrenciaId ?? undefined,
          lancamento: l,
          descricaoBusca: norm(l.descricaoOriginal),
        })
      } else {
        const fatura = dados.faturas.find((f) => f.id === o.faturaId)!
        const cartao = dados.cartoes.find((c) => c.id === fatura.cartaoId)?.apelido ?? 'Cartão'
        if (o.tipo === 'compra') {
          const c = dados.compras.find((x) => x.id === o.id)!
          const rec = nomeRec(c.recorrenciaId)
          itens.push({
            chave: `c:${c.id}`,
            data: c.data,
            titulo: c.descricao,
            sub: [o.valorCentavos < 0 ? 'Estorno' : null, fatia.nome, cartao, rec ? `Recorrente: ${rec}` : null].filter(Boolean).join(' · '),
            gastoCentavos: o.valorCentavos,
            valorContaCentavos: -o.valorCentavos,
            contaNosGastos: true,
            categoria: fatia.chave,
            forma: 'cartao',
            recorrenciaId: c.recorrenciaId ?? undefined,
            faturaId: fatura.id,
            descricaoBusca: norm(`${c.descricao} ${cartao}`),
          })
        } else {
          // Parte da fatura sem compras detalhadas: entra no dia do vencimento (ou no começo do mês).
          itens.push({
            chave: `f:${fatura.id}`,
            data: fatura.vencimento && mesDe(fatura.vencimento) === mes ? fatura.vencimento : `${mes}-01`,
            titulo: `${cartao} · fatura de ${nomeDoMes(fatura.mesReferencia)}`,
            sub: 'Parte da fatura ainda sem compras detalhadas',
            gastoCentavos: o.valorCentavos,
            valorContaCentavos: -o.valorCentavos,
            contaNosGastos: true,
            categoria: SEM_DETALHAMENTO,
            forma: 'cartao',
            faturaId: fatura.id,
            descricaoBusca: norm(`${cartao} FATURA`),
          })
        }
      }
    }
  }

  // 2. O que fica fora dos gastos: receitas, transferências, aportes, pagamentos de fatura…
  for (const l of dados.lancamentos.filter((x) => mesDe(x.data) === mes && x.tipo !== 'despesa' && x.tipo !== 'estorno')) {
    const inv = dados.categoriasInvestimento.find((c) => c.id === l.categoriaInvestimentoId)?.nome
    itens.push({
      chave: `l:${l.id}`,
      data: l.data,
      titulo: l.descricaoOriginal,
      sub: [TIPOS[l.tipo].rotulo, inv, l.formaPagamento && l.formaPagamento !== 'outro' ? FORMAS[l.formaPagamento] : null, 'fora dos gastos'].filter(Boolean).join(' · '),
      gastoCentavos: 0,
      valorContaCentavos: l.valorCentavos,
      contaNosGastos: false,
      categoria: '',
      forma: l.formaPagamento ?? 'outro',
      recorrenciaId: l.recorrenciaId ?? undefined,
      lancamento: l,
      descricaoBusca: norm(l.descricaoOriginal),
    })
  }

  // 3. Recorrências ainda sem lançamento no mês: aparecem para você saber o que vem, mas não somam.
  for (const e of estadoDasRecorrencias(dados, mes, hoje).filter((x) => x.situacao !== 'confirmada')) {
    const rec = e.recorrencia
    itens.push({
      chave: `p:${rec.id}`,
      data: e.dataPrevista,
      titulo: rec.nome,
      sub: 'Recorrente · não soma até vincular a um lançamento',
      gastoCentavos: 0,
      valorContaCentavos: -rec.valorEsperadoCentavos,
      contaNosGastos: false,
      categoria: rec.categoriaId ?? A_CLASSIFICAR,
      forma: rec.meio === 'cartao' ? 'cartao' : 'outro',
      recorrenciaId: rec.id,
      situacaoRecorrencia: e.situacao,
      descricaoBusca: norm(rec.nome),
    })
  }

  // Mais recentes primeiro; no mesmo dia, previstas por último.
  return itens.sort((a, b) => b.data.localeCompare(a.data) || Number(!!a.situacaoRecorrencia) - Number(!!b.situacaoRecorrencia) || a.titulo.localeCompare(b.titulo))
}

export function filtrar(itens: ItemDoDia[], f: Filtros): ItemDoDia[] {
  const busca = norm(f.busca.trim())
  return itens.filter((i) => {
    const previsao = !!i.situacaoRecorrencia
    if (f.mostrar === 'gastos' && !i.contaNosGastos && !previsao) return false
    if (f.mostrar === 'fora' && (i.contaNosGastos || previsao)) return false
    if (f.categoria && i.categoria !== f.categoria) return false
    if (f.forma && i.forma !== f.forma) return false
    if (f.recorrentes && !i.recorrenciaId) return false
    if (busca && !i.descricaoBusca.includes(busca)) return false
    return true
  })
}

export type TotaisDaLista = { gastosCentavos: number; quantidade: number; previstasCentavos: number }

export function totais(itens: ItemDoDia[]): TotaisDaLista {
  return {
    gastosCentavos: itens.reduce((a, i) => a + i.gastoCentavos, 0),
    quantidade: itens.filter((i) => !i.situacaoRecorrencia).length,
    previstasCentavos: itens.filter((i) => i.situacaoRecorrencia === 'prevista').reduce((a, i) => a - i.valorContaCentavos, 0),
  }
}
