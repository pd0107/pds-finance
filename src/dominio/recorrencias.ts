import { mesDe, ultimoDia } from './dinheiro'
import type { Dados, Data, Mes, Recorrencia } from './tipos'

// Contas que se repetem todo mês. Regras:
//  * prevista: ainda não chegou o dia (ou o mês) e nenhum lançamento foi vinculado. NÃO soma em nada;
//  * confirmada: um lançamento da conta (ou compra do cartão) do mês está vinculado. Soma, pelo valor real;
//  * não apareceu: o dia já passou e nada foi vinculado. Também não soma; serve de alerta.
// Conta: vale o mês da data do lançamento. Cartão: o mês de referência da fatura (mesmo critério dos gastos).

export type SituacaoRecorrencia = 'prevista' | 'confirmada' | 'nao_apareceu'

export type ItemVinculado = { tipo: 'lancamento' | 'compra'; id: string; data: Data; descricao: string; valorCentavos: number }

export type EstadoRecorrencia = {
  recorrencia: Recorrencia
  situacao: SituacaoRecorrencia
  /** Dia previsto dentro do mês (31 vira o último dia em meses curtos). */
  dataPrevista: Data
  vinculado?: ItemVinculado
  /** Valor que entra no total: o real se confirmada; 0 se prevista ou não apareceu. */
  valorQueSomaCentavos: number
}

export const SITUACOES_RECORRENCIA: Record<SituacaoRecorrencia, string> = {
  prevista: 'Prevista',
  confirmada: 'Confirmada',
  nao_apareceu: 'Não apareceu',
}

export function dataPrevista(r: Pick<Recorrencia, 'diaPrevisto'>, mes: Mes): Data {
  const fim = Number(ultimoDia(mes).slice(8))
  return `${mes}-${String(Math.min(r.diaPrevisto, fim)).padStart(2, '0')}`
}

/** Itens do mês ligados a uma recorrência (gastos: valor positivo). */
export function vinculadosNoMes(dados: Dados, mes: Mes): (ItemVinculado & { recorrenciaId: string })[] {
  const daConta = dados.lancamentos
    .filter((l) => l.recorrenciaId && mesDe(l.data) === mes)
    .map((l) => ({ tipo: 'lancamento' as const, id: l.id, data: l.data, descricao: l.descricaoOriginal, valorCentavos: -l.valorCentavos, recorrenciaId: l.recorrenciaId! }))
  const faturasDoMes = new Set(dados.faturas.filter((f) => f.mesReferencia === mes).map((f) => f.id))
  const doCartao = dados.compras
    .filter((c) => c.recorrenciaId && faturasDoMes.has(c.faturaId))
    .map((c) => ({ tipo: 'compra' as const, id: c.id, data: c.data, descricao: c.descricao, valorCentavos: c.valorCentavos, recorrenciaId: c.recorrenciaId! }))
  return [...daConta, ...doCartao]
}

export function estadoDasRecorrencias(dados: Dados, mes: Mes, hoje: Data): EstadoRecorrencia[] {
  const vinculados = vinculadosNoMes(dados, mes)
  return dados.recorrencias
    .filter((r) => {
      const temVinculo = vinculados.some((v) => v.recorrenciaId === r.id)
      // Inativa ou criada depois deste mês: só aparece se tiver algo vinculado nele.
      return temVinculo || (r.ativa && mesDe(r.criadoEm) <= mes)
    })
    .map((r) => {
      const vinculado = vinculados.find((v) => v.recorrenciaId === r.id)
      const prevista = dataPrevista(r, mes)
      const situacao: SituacaoRecorrencia = vinculado ? 'confirmada' : hoje <= prevista ? 'prevista' : 'nao_apareceu'
      return {
        recorrencia: r,
        situacao,
        dataPrevista: prevista,
        vinculado,
        valorQueSomaCentavos: vinculado ? vinculado.valorCentavos : 0,
      }
    })
    .sort((a, b) => a.dataPrevista.localeCompare(b.dataPrevista) || a.recorrencia.nome.localeCompare(b.recorrencia.nome))
}

export type ResumoRecorrencias = { confirmadasCentavos: number; previstasCentavos: number; naoApareceram: number }

export function resumoRecorrencias(estados: EstadoRecorrencia[]): ResumoRecorrencias {
  return {
    confirmadasCentavos: estados.reduce((a, e) => a + e.valorQueSomaCentavos, 0),
    previstasCentavos: estados.filter((e) => e.situacao === 'prevista').reduce((a, e) => a + e.recorrencia.valorEsperadoCentavos, 0),
    naoApareceram: estados.filter((e) => e.situacao === 'nao_apareceu').length,
  }
}

export type Candidato = ItemVinculado & { pontos: number; motivo: string }

/**
 * Lançamentos do mês que podem ser a recorrência: despesas da conta (ou compras do cartão escolhido),
 * ainda sem recorrência. Ordenados pela semelhança de valor e pela proximidade do dia previsto.
 */
export function candidatosParaVincular(dados: Dados, r: Recorrencia, mes: Mes): Candidato[] {
  const prevista = new Date(dataPrevista(r, mes)).getTime()
  const pontuar = (valor: number, data: Data) => {
    const difValor = Math.abs(valor - r.valorEsperadoCentavos) / r.valorEsperadoCentavos
    const difDias = Math.abs(new Date(data).getTime() - prevista) / 86400000
    return difValor * 100 + difDias
  }
  const motivo = (valor: number) =>
    valor === r.valorEsperadoCentavos ? 'Mesmo valor' : `Valor ${valor > r.valorEsperadoCentavos ? 'maior' : 'menor'} que o esperado`

  const itens: ItemVinculado[] =
    r.meio === 'conta'
      ? dados.lancamentos
          .filter((l) => !l.recorrenciaId && l.tipo === 'despesa' && mesDe(l.data) === mes)
          .map((l) => ({ tipo: 'lancamento', id: l.id, data: l.data, descricao: l.descricaoOriginal, valorCentavos: -l.valorCentavos }))
      : dados.compras
          .filter((c) => {
            const f = dados.faturas.find((x) => x.id === c.faturaId)
            return !c.recorrenciaId && c.valorCentavos > 0 && f?.mesReferencia === mes && (!r.cartaoId || f.cartaoId === r.cartaoId)
          })
          .map((c) => ({ tipo: 'compra', id: c.id, data: c.data, descricao: c.descricao, valorCentavos: c.valorCentavos }))

  return itens
    .map((i) => ({ ...i, pontos: pontuar(i.valorCentavos, i.data), motivo: motivo(i.valorCentavos) }))
    .sort((a, b) => a.pontos - b.pontos)
}

export const descricaoDoMeio = (r: Recorrencia, dados: Dados) =>
  r.meio === 'cartao' ? `Cartão ${dados.cartoes.find((c) => c.id === r.cartaoId)?.apelido ?? ''}`.trim() : 'Conta'

export const textoPrevisto = (e: EstadoRecorrencia) =>
  e.situacao === 'confirmada' ? '' : `${e.situacao === 'prevista' ? 'Prevista para' : 'Era esperada em'} ${e.dataPrevista.slice(8)}/${e.dataPrevista.slice(5, 7)}`

