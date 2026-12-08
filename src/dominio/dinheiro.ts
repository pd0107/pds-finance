import type { Data, Mes } from './tipos'

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 123456 → "R$ 1.234,56" (com espaço comum, não o espaço especial do Intl). */
export function formatarReais(centavos: number): string {
  return reais.format(centavos / 100).replace(/ /g, ' ')
}

/**
 * Lê um valor digitado e devolve centavos (sempre positivo), ou null se for inválido ou zero.
 * Aceita "1.234,56", "1234,5", "R$ 200", "200" e também "12.50" (ponto decimal do teclado do celular).
 * Ponto seguido de exatamente 3 dígitos é separador de milhar: "1.234" = mil duzentos e trinta e quatro.
 */
export function lerReais(texto: string): number | null {
  let t = texto.replace(/R\$/gi, '').replace(/\s/g, '').replace(/^-/, '')
  if (!t) return null
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.')
  } else if (/\.\d{3}(\.|$)/.test(t)) {
    t = t.replace(/\./g, '')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  const [inteiro, decimal = ''] = t.split('.')
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'))
  return centavos > 0 && Number.isSafeInteger(centavos) ? centavos : null
}

/** 123456 → "1.234,56" (para preencher um campo de edição) */
export function reaisParaCampo(centavos: number): string {
  return formatarReais(Math.abs(centavos)).replace(/^-?R\$\s?/, '')
}

export function mesDe(data: Data): Mes {
  return data.slice(0, 7)
}

const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** '2026-11' → "novembro de 2026" */
export function nomeDoMes(mes: Mes): string {
  const [ano, m] = mes.split('-').map(Number)
  return `${NOMES_MES[m - 1]} de ${ano}`
}

/** '2026-11-05' → "05/11/2026" */
export function formatarData(data: Data): string {
  const [a, m, d] = data.split('-')
  return `${d}/${m}/${a}`
}

/** Soma meses: ('2026-01', -1) → '2025-12' */
export function somarMeses(mes: Mes, quantidade: number): Mes {
  const [ano, m] = mes.split('-').map(Number)
  const total = ano * 12 + (m - 1) + quantidade
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Data de hoje no fuso do aparelho, como 'AAAA-MM-DD'. */
export function hojeLocal(): Data {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function primeiroDia(mes: Mes): Data {
  return `${mes}-01`
}

export function ultimoDia(mes: Mes): Data {
  const [ano, m] = mes.split('-').map(Number)
  const dia = new Date(Date.UTC(ano, m, 0)).getUTCDate()
  return `${mes}-${String(dia).padStart(2, '0')}`
}

/** Dia seguinte, em texto 'AAAA-MM-DD' (sem fuso horário envolvido). */
export function diaSeguinte(data: Data): Data {
  const d = new Date(`${data}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
