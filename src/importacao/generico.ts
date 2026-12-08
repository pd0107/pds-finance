import type { Data, FormaPagamento } from '../dominio/tipos'
import type { Linha } from './linhas'

// Leitor GENÉRICO de extrato: reconhece "data · descrição · valor [· saldo]" em formato brasileiro.
// O leitor específico do Itaú (etapa 5) refina estas regras com a amostra real.

export type MovimentoLido = {
  /** Posição no documento: usada como chave na revisão. */
  ordem: number
  data: Data
  descricao: string
  valorCentavos: number
  formaPagamento?: FormaPagamento
  confianca: 'ok' | 'incerta'
  motivo?: string
  pagina: number
}

export type ExtratoLido = {
  movimentos: MovimentoLido[]
  saldoInicialCentavos: number | null
  saldoFinalCentavos: number | null
  periodoInicio: Data | null
  periodoFim: Data | null
}

// 1.234,56 · -1.234,56 · 1.234,56- · 1.234,56 D · R$ 15,00 · (o sinal pode estar antes ou depois)
const VALOR = /(?<![\d.,])([-+])?\s?(?:R\$\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d,])(?:\s?([-DC])(?![A-Za-zÀ-ú]))?/g
const DATA_INICIO = /^(\d{2})\/(\d{2})(?:\/(\d{4}|\d{2}))?(?!\d)/
const DATA_COMPLETA = /(?<!\d)(\d{2})\/(\d{2})\/(\d{4})(?!\d)/g
const PERIODO = /(\d{2}\/\d{2}\/\d{4})\s*(?:a|até|ate|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i

type ValorAchado = { centavos: number; inicio: number; fim: number }

export function valoresNaLinha(texto: string): ValorAchado[] {
  return [...texto.matchAll(VALOR)].map((m) => {
    const absoluto = Number(m[2].replace(/\./g, '')) * 100 + Number(m[3])
    const negativo = m[1] === '-' || m[4] === '-' || m[4] === 'D'
    return { centavos: negativo ? -absoluto : absoluto, inicio: m.index!, fim: m.index! + m[0].length }
  })
}

export const temValor = (texto: string) => valoresNaLinha(texto).length > 0

const dataIso = (d: string, m: string, a: string) => `${a}-${m}-${d}`
const valida = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}
const brParaIso = (br: string) => {
  const [d, m, a] = br.split('/')
  return dataIso(d, m, a)
}

/** Ano para datas "dd/mm" sem ano: o das datas completas do documento (com virada de ano). */
function anoProvavel(mes: number, referencias: Data[], hoje: Data): number {
  const base = referencias.length ? referencias.reduce((a, b) => (a > b ? a : b)) : hoje
  const [ano, mesBase] = base.split('-').map(Number)
  return mes > mesBase ? ano - 1 : ano
}

export function interpretarExtrato(linhas: Linha[], hoje: Data): ExtratoLido {
  const textoTodo = linhas.map((l) => l.texto).join('\n')
  const completas = [...textoTodo.matchAll(DATA_COMPLETA)].map((m) => dataIso(m[1], m[2], m[3])).filter(valida)
  const periodo = textoTodo.match(PERIODO)

  const movimentos: MovimentoLido[] = []
  const saldos: { centavos: number; texto: string }[] = []
  let anterior: { mov: MovimentoLido; y: number; pagina: number } | null = null
  let ultimaData: Data | null = null

  for (const linha of linhas) {
    const texto = linha.texto
    const valores = valoresNaLinha(texto)
    const mData = texto.match(DATA_INICIO)

    // Linhas de saldo e totais viram metadados, não movimentações.
    if (/\bSALDO\b/i.test(texto) && valores.length) {
      saldos.push({ centavos: valores.at(-1)!.centavos, texto })
      anterior = null
      continue
    }
    if (/^\s*(TOTAL|SUBTOTAL)\b/i.test(texto)) {
      anterior = null
      continue
    }

    if (!mData && !valores.length) {
      // Só texto: continuação da descrição anterior, se estiver logo abaixo dela.
      if (anterior && anterior.pagina === linha.pagina && anterior.y - linha.y <= 14) {
        anterior.mov.descricao = `${anterior.mov.descricao} ${texto}`.trim()
        anterior.y = linha.y
      }
      continue
    }

    let data: Data | null = null
    let motivo: string | undefined
    if (mData) {
      const [, d, m, a] = mData
      const ano = a ? (a.length === 2 ? `20${a}` : a) : String(anoProvavel(Number(m), completas, hoje))
      const iso = dataIso(d, m, ano)
      if (valida(iso)) data = iso
      else motivo = 'Data inválida'
    }
    if (!data && ultimaData && !mData) {
      data = ultimaData
      motivo = 'Data herdada da linha anterior'
    }

    const inicioDescricao = mData ? mData[0].length : 0
    const fimDescricao = valores.length ? valores[0].inicio : texto.length
    const descricao = texto.slice(inicioDescricao, fimDescricao).trim()

    if (!valores.length) motivo = 'Sem valor'
    if (!data) motivo ??= 'Sem data'

    const mov: MovimentoLido = {
      ordem: movimentos.length,
      data: data ?? hoje,
      descricao: descricao || texto,
      // Com dois ou mais valores, o primeiro é o movimento e o último costuma ser o saldo do dia.
      valorCentavos: valores[0]?.centavos ?? 0,
      confianca: motivo ? 'incerta' : 'ok',
      motivo,
      pagina: linha.pagina,
    }
    movimentos.push(mov)
    anterior = { mov, y: linha.y, pagina: linha.pagina }
    if (data) ultimaData = data
  }

  const inicial = saldos.find((s) => /ANTERIOR|INICIAL/i.test(s.texto)) ?? (saldos.length > 1 ? saldos[0] : undefined)
  const finalSaldo =
    [...saldos].reverse().find((s) => /FINAL|ATUAL|DISPON/i.test(s.texto)) ??
    (saldos.length > 1 || (saldos.length === 1 && saldos[0] !== inicial) ? saldos.at(-1) : undefined)

  const datasMov = movimentos.filter((m) => m.confianca === 'ok' || m.motivo !== 'Sem data').map((m) => m.data).sort()
  return {
    movimentos,
    saldoInicialCentavos: inicial?.centavos ?? null,
    saldoFinalCentavos: finalSaldo && finalSaldo !== inicial ? finalSaldo.centavos : null,
    periodoInicio: periodo ? brParaIso(periodo[1]) : (datasMov[0] ?? null),
    periodoFim: periodo ? brParaIso(periodo[2]) : (datasMov.at(-1) ?? null),
  }
}

/** saldo inicial + movimentos − saldo final. Zero quando bate; null quando o extrato não traz os dois saldos. */
export function diferencaConciliacao(e: Pick<ExtratoLido, 'saldoInicialCentavos' | 'saldoFinalCentavos'>, valores: number[]): number | null {
  if (e.saldoInicialCentavos === null || e.saldoFinalCentavos === null) return null
  return e.saldoInicialCentavos + valores.reduce((a, b) => a + b, 0) - e.saldoFinalCentavos
}
