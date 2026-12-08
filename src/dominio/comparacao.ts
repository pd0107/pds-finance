import { resumoDoMes } from './calculos'
import { mesDe, somarMeses } from './dinheiro'
import type { Dados, Data, Mes } from './tipos'

// Comparação entre meses. Usa o mesmo resumo da Visão geral, então os números batem com os de cada mês.

export type PontoEvolucao = {
  mes: Mes
  gastosCentavos: number
  aportesCentavos: number
  parcial: boolean
  motivosParcial: string[]
  /** Nenhum lançamento, fatura ou extrato no mês (ex.: antes de começar a usar o app). */
  semDados: boolean
}

/** Os `quantidade` meses terminando em `mesFinal` (inclusive), do mais antigo para o mais recente. */
export function evolucao(dados: Dados, mesFinal: Mes, hoje: Data, quantidade = 6): PontoEvolucao[] {
  return Array.from({ length: quantidade }, (_, i) => somarMeses(mesFinal, i - quantidade + 1)).map((mes) => {
    const r = resumoDoMes(dados, mes, hoje)
    const semDados =
      !dados.lancamentos.some((l) => mesDe(l.data) === mes) &&
      !dados.faturas.some((f) => f.mesReferencia === mes) &&
      !dados.importacoes.some((i) => mesDe(i.periodoInicio) <= mes && mes <= mesDe(i.periodoFim))
    return { mes, gastosCentavos: r.gastosCentavos, aportesCentavos: r.aportesCentavos, parcial: r.parcial, motivosParcial: r.motivosParcial, semDados }
  })
}

export type Variacao = {
  chave: string
  nome: string
  anteriorCentavos: number
  atualCentavos: number
  /** atual − anterior (positivo = gastou mais). */
  variacaoCentavos: number
}

export type Comparacao = {
  mes: Mes
  mesAnterior: Mes
  totalAtualCentavos: number
  totalAnteriorCentavos: number
  variacaoTotalCentavos: number
  /** Categorias que mais mudaram em reais (para cima ou para baixo), maiores primeiro. */
  maioresVariacoes: Variacao[]
  /** Algum dos dois meses está incompleto: a comparação pode enganar. */
  algumParcial: boolean
}

export function compararComAnterior(dados: Dados, mes: Mes, hoje: Data, limite = 5): Comparacao {
  const mesAnterior = somarMeses(mes, -1)
  const atual = resumoDoMes(dados, mes, hoje)
  const anterior = resumoDoMes(dados, mesAnterior, hoje)
  const chaves = new Set([...atual.porCategoria, ...anterior.porCategoria].map((f) => f.chave))
  const variacoes: Variacao[] = [...chaves]
    .map((chave) => {
      const a = atual.porCategoria.find((f) => f.chave === chave)
      const b = anterior.porCategoria.find((f) => f.chave === chave)
      const atualCentavos = a?.valorCentavos ?? 0
      const anteriorCentavos = b?.valorCentavos ?? 0
      return { chave, nome: (a ?? b)!.nome, atualCentavos, anteriorCentavos, variacaoCentavos: atualCentavos - anteriorCentavos }
    })
    .filter((v) => v.variacaoCentavos !== 0)
    .sort((x, y) => Math.abs(y.variacaoCentavos) - Math.abs(x.variacaoCentavos) || x.nome.localeCompare(y.nome))

  return {
    mes,
    mesAnterior,
    totalAtualCentavos: atual.gastosCentavos,
    totalAnteriorCentavos: anterior.gastosCentavos,
    variacaoTotalCentavos: atual.gastosCentavos - anterior.gastosCentavos,
    maioresVariacoes: variacoes.slice(0, limite),
    algumParcial: atual.parcial || anterior.parcial,
  }
}

// ---------- Medidor "gastos do mês × referência" ----------

export type ModoReferencia = 'anterior' | 'media3'

export type Medidor = {
  atualCentavos: number
  /** Valor de comparação; null quando não há mês com dados para comparar. */
  referenciaCentavos: number | null
  /** Meses usados na referência (para o texto explicativo). */
  mesesReferencia: Mes[]
  /** atual − referência (positivo = gastou mais). */
  diferencaCentavos: number | null
  /** Variação em % arredondada (null sem referência ou referência zero). */
  variacaoPct: number | null
  /** Fração preenchida da barra (0–1) e posição da marca da referência (0–1). A escala é o maior dos dois valores. */
  preenchido: number
  marcaReferencia: number | null
  algumParcial: boolean
}

/**
 * Compara o mês com o anterior ou com a média dos 3 meses anteriores (só meses com dados).
 * Usa os mesmos números do gráfico de evolução, então tudo bate com o total do mês.
 */
export function medidorDoMes(dados: Dados, mes: Mes, hoje: Data, modo: ModoReferencia): Medidor {
  const pontos = evolucao(dados, mes, hoje, 4)
  const atual = pontos[pontos.length - 1]
  const anteriores = pontos.slice(0, -1).reverse() // do mais recente para o mais antigo
  const usados = (modo === 'anterior' ? anteriores.slice(0, 1) : anteriores).filter((p) => !p.semDados)
  const referencia = usados.length ? Math.round(usados.reduce((a, p) => a + p.gastosCentavos, 0) / usados.length) : null
  const atualC = Math.max(atual.gastosCentavos, 0)
  const escala = Math.max(atualC, referencia ?? 0, 1)
  const diferenca = referencia === null ? null : atual.gastosCentavos - referencia
  return {
    atualCentavos: atual.gastosCentavos,
    referenciaCentavos: referencia,
    mesesReferencia: usados.map((p) => p.mes),
    diferencaCentavos: diferenca,
    variacaoPct: referencia ? Math.round(((atual.gastosCentavos - referencia) / referencia) * 100) : null,
    preenchido: atualC / escala,
    marcaReferencia: referencia === null ? null : Math.max(referencia, 0) / escala,
    algumParcial: atual.parcial || usados.some((p) => p.parcial),
  }
}
