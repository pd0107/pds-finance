import { mesDe, somarMeses } from './dinheiro'
import type { Dados, Mes } from './tipos'

/** Metas de constância, em meses seguidos. */
export const METAS_CONSTANCIA = [1, 3, 6, 12, 24, 36, 60]

export type MesDeConstancia = {
  mes: Mes
  /** Houve aporte neste mês. */
  investiu: boolean
  /** Faz parte da sequência atual. */
  naSequencia: boolean
  /** Ainda não chegou. */
  futuro: boolean
  aportesCentavos: number
}

export type Constancia = {
  /** Meses seguidos investindo, contados até `mes` (ou até o mês anterior, se o mês de hoje ainda não teve aporte). */
  sequencia: number
  /** Próxima meta e quantos meses faltam. Nula depois da maior meta. */
  proxima: { meta: number; faltam: number } | null
  /** Os 12 meses do ano de `mes`. */
  ano: number
  meses: MesDeConstancia[]
}

/**
 * Constância de investimento: quantos meses seguidos tiveram pelo menos um aporte.
 * Só conta "aporte" (retirada, transferência e gastos não entram). Dados parciais não quebram a conta:
 * `desmarcados` são meses que a pessoa marcou à mão como "não investi". O mês de hoje, enquanto não tiver aporte, apenas não soma — a sequência anterior continua valendo.
 */
export function constanciaDeInvestimento(dados: Dados, mes: Mes, hoje: string, desmarcados: ReadonlySet<Mes> = new Set()): Constancia {
  const porMes = new Map<Mes, number>()
  for (const l of dados.lancamentos) {
    if (l.tipo !== 'aporte') continue
    const m = mesDe(l.data)
    porMes.set(m, (porMes.get(m) ?? 0) - l.valorCentavos)
  }
  const investiu = (m: Mes) => (porMes.get(m) ?? 0) > 0 && !desmarcados.has(m)

  const mesHoje = mesDe(hoje)
  // A sequência é contada até o mês escolhido, sem passar de hoje.
  const fim = mes > mesHoje ? mesHoje : mes
  const inicio = investiu(fim) || fim !== mesHoje ? fim : somarMeses(fim, -1)
  let sequencia = 0
  while (investiu(somarMeses(inicio, -sequencia))) sequencia++

  const ano = Number(mes.slice(0, 4))
  const meses: MesDeConstancia[] = Array.from({ length: 12 }, (_, i) => {
    const m = `${ano}-${String(i + 1).padStart(2, '0')}`
    const dentro = sequencia > 0 && m <= inicio && m > somarMeses(inicio, -sequencia)
    return { mes: m, investiu: investiu(m), naSequencia: dentro, futuro: m > mesHoje, aportesCentavos: desmarcados.has(m) ? 0 : (porMes.get(m) ?? 0) }
  })

  const meta = METAS_CONSTANCIA.find((x) => x > sequencia)
  return { sequencia, proxima: meta ? { meta, faltam: meta - sequencia } : null, ano, meses }
}
