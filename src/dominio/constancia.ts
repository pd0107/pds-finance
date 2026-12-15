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
  /** Marcado à mão (vale mais que os lançamentos). */
  manual: boolean
}

export type Constancia = {
  /** Meses seguidos da sequência mais recente (até `mes`). */
  /** A sequência segue em andamento (o último aporte é do mês atual ou do anterior). */
  sequencia: number
  emAndamento: boolean
  /** Próxima meta e quantos meses faltam. Nula depois da maior meta. */
  proxima: { meta: number; faltam: number } | null
  /** Os 12 meses do ano de `mes`. */
  ano: number
  meses: MesDeConstancia[]
}

/**
 * Constância de investimento: quantos meses seguidos tiveram pelo menos um aporte.
 * Só conta "aporte" (retirada, transferência e gastos não entram). Dados parciais não quebram a conta:
 * `manuais` são meses que a pessoa marcou à mão (true = investi, false = não investi) e valem mais que os lançamentos. O mês de hoje, enquanto não tiver aporte, apenas não soma — a sequência anterior continua valendo.
 */
export function constanciaDeInvestimento(dados: Dados, mes: Mes, hoje: string, manuais: ReadonlyMap<Mes, boolean> = new Map()): Constancia {
  const porMes = new Map<Mes, number>()
  for (const l of dados.lancamentos) {
    if (l.tipo !== 'aporte') continue
    const m = mesDe(l.data)
    porMes.set(m, (porMes.get(m) ?? 0) - l.valorCentavos)
  }
  const investiu = (m: Mes) => manuais.get(m) ?? (porMes.get(m) ?? 0) > 0

  const mesHoje = mesDe(hoje)
  // Conta a sequência mais recente: termina no último mês com aporte até o mês escolhido (sem passar de hoje).
  // Se esse mês não for o atual, a sequência já terminou, e continua aparecendo para mostrar o que você conseguiu.
  let fim = mes > mesHoje ? mesHoje : mes
  if (!investiu(fim) && fim === mesHoje) fim = somarMeses(fim, -1)
  const todos = [...new Set([...porMes.keys(), ...manuais.keys()])].filter((m) => investiu(m) && m <= fim).sort()
  const ultimo = todos[todos.length - 1]
  const inicio = ultimo ?? fim
  let sequencia = 0
  while (ultimo && investiu(somarMeses(inicio, -sequencia))) sequencia++

  const ano = Number(mes.slice(0, 4))
  const meses: MesDeConstancia[] = Array.from({ length: 12 }, (_, i) => {
    const m = `${ano}-${String(i + 1).padStart(2, '0')}`
    const dentro = sequencia > 0 && m <= inicio && m > somarMeses(inicio, -sequencia)
    return { mes: m, investiu: investiu(m), naSequencia: dentro, futuro: m > mesHoje, aportesCentavos: porMes.get(m) ?? 0, manual: manuais.has(m) }
  })

  const meta = METAS_CONSTANCIA.find((x) => x > sequencia)
  const emAndamento = sequencia > 0 && inicio >= somarMeses(mesHoje, -1) && inicio >= somarMeses(fim, -1)
  return { sequencia, emAndamento, proxima: meta ? { meta, faltam: meta - sequencia } : null, ano, meses }
}

/** Frase de incentivo conforme a sequência. */
export function fraseDeIncentivo(sequencia: number, emAndamento: boolean): string {
  if (sequencia === 0) return 'Todo grande patrimônio começa com um primeiro aporte. Que tal começar este mês?'
  if (!emAndamento) return `Você chegou a ${sequencia} ${sequencia === 1 ? 'mês' : 'meses'} seguidos. Um novo aporte retoma a sequência, e você já sabe que consegue.`
  if (sequencia === 1) return 'Primeiro passo dado! Repetir no mês que vem é o que forma o hábito.'
  if (sequencia === 2) return 'Dois meses seguidos: o hábito está nascendo. Não quebre a corrente.'
  if (sequencia < 6) return 'Constância vale mais que valor. Cada aporte, por menor que seja, conta.'
  if (sequencia < 12) return 'Meio ano de disciplina! Você já investe no automático, e o seu eu do futuro agradece.'
  if (sequencia < 24) return 'Um ano inteiro investindo. Isso é hábito de quem constrói patrimônio de verdade.'
  if (sequencia < 36) return 'Mais de um ano de constância. O tempo está trabalhando a seu favor.'
  return 'Constância de elite: anos de aportes em sequência. Que orgulho de ver essa disciplina.'
}
