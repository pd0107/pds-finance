import type { Data, FormaPagamento } from '../dominio/tipos'
import { valoresNaLinha, type ExtratoLido, type MovimentoLido } from './generico'
import type { Celula, Linha } from './linhas'

// Leitor do extrato de conta corrente do Itaú (PDF do app / internet banking).
//
// Layout observado na amostra:
//  * colunas: Data · Lançamentos (natureza) · Descrição · Valor (R$) · Saldo (R$);
//  * do mais recente para o mais antigo;
//  * "Lançamentos futuros" vem antes e NÃO entra (são agendamentos);
//  * linhas só com data + saldo são o saldo no fim daquele dia (não aparecem em todo dia:
//    fins de semana somam no dia útil seguinte); a última delas é o saldo anterior ao período;
//  * natureza e descrição podem continuar na linha de baixo ("PAGAMENTO DE PIX QR" / "CODE");
//  * depois vêm "Posição consolidada" e "Limites", que não são movimentações.

export type BlocoDiario = {
  /** Dia do saldo informado no extrato. */
  data: Data
  saldoCentavos: number
  /** Saldo da linha de saldo seguinte (mais antiga). Null na última, que é o saldo anterior. */
  saldoAnteriorCentavos: number | null
  /** Movimentos (pela ordem) que levam do saldo anterior a este saldo. */
  ordens: number[]
}

export type ExtratoItau = ExtratoLido & { banco: 'itau'; blocos: BlocoDiario[] }

type Colunas = { natureza: number; descricao: number; valor: number; saldo: number }

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim()

function colunasDoCabecalho(l: Linha): Colunas | null {
  const x = (nome: string) => l.celulas.find((c) => norm(c.texto).startsWith(nome))?.x
  const [data, lanc, desc, valor, saldo] = ['DATA', 'LANCAMENTOS', 'DESCRICAO', 'VALOR', 'SALDO'].map(x)
  if ([data, lanc, desc, valor, saldo].some((v) => v === undefined)) return null
  // Limites entre colunas: o valor é alinhado à direita, então começa um pouco depois do título.
  return { natureza: (data! + lanc!) / 2, descricao: (lanc! + desc!) / 2, valor: valor! - 12, saldo: saldo! - 6 }
}

/** O PDF é um extrato do Itaú neste layout? (cabeçalho de colunas característico) */
export function ehExtratoItau(linhas: Linha[]): boolean {
  return linhas.some((l) => colunasDoCabecalho(l) !== null) && linhas.some((l) => /extrato conta corrente/i.test(l.texto))
}

const DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/
const PERIODO = /(\d{2})\/(\d{2})\/(\d{4})\s*at[ée]\s*(\d{2})\/(\d{2})\/(\d{4})/i

export function formaPelaNatureza(natureza: string): FormaPagamento {
  const n = norm(natureza)
  if (/PIX/.test(n)) return 'pix'
  if (/BOLETO/.test(n)) return 'boleto'
  if (/\bTED\b|\bDOC\b|TRANSFERENCIA/.test(n)) return 'ted'
  if (/TARIFA|CESTA|PACOTE/.test(n)) return 'tarifa'
  if (/COMPRA DEBITO|COMPRA NO DEBITO|CARTAO DEBITO/.test(n)) return 'debito'
  return 'outro'
}

type Celulas = { data?: string; natureza: string; descricao: string; valores: Celula[]; saldos: Celula[] }

function separar(l: Linha, c: Colunas): Celulas {
  const r: Celulas = { natureza: '', descricao: '', valores: [], saldos: [] }
  for (const cel of l.celulas) {
    if (cel.x < c.natureza && DATA.test(cel.texto)) r.data = cel.texto
    else if (cel.x >= c.saldo && valoresNaLinha(cel.texto).length) r.saldos.push(cel)
    else if (cel.x >= c.valor && valoresNaLinha(cel.texto).length) r.valores.push(cel)
    else if (cel.x < c.descricao) r.natureza = `${r.natureza} ${cel.texto}`.trim()
    else r.descricao = `${r.descricao} ${cel.texto}`.trim()
  }
  return r
}

const centavos = (cel: Celula) => valoresNaLinha(cel.texto)[0].centavos
const iso = (d: string) => {
  const [, dd, mm, aa] = d.match(DATA)!
  return `${aa}-${mm}-${dd}`
}

type Movimento = MovimentoLido & { natureza: string; detalhe: string }

export function interpretarItau(linhas: Linha[]): ExtratoItau {
  let secao: 'antes' | 'futuros' | 'lancamentos' | 'fim' = 'antes'
  let colunas: Colunas | null = null
  const movimentos: Movimento[] = []
  const saldos: { data: Data; centavos: number; aposOrdem: number }[] = []
  let ultimo: { mov: Movimento; y: number; pagina: number } | null = null
  let periodo: RegExpMatchArray | null = null

  for (const l of linhas) {
    const t = norm(l.texto)
    periodo ??= l.texto.match(PERIODO)
    if (t === 'LANCAMENTOS FUTUROS') {
      secao = 'futuros'
      continue
    }
    if (t === 'LANCAMENTOS') {
      secao = 'lancamentos'
      continue
    }
    if (/^POSICAO CONSOLIDADA|^LIMITES$/.test(t)) {
      secao = 'fim'
      continue
    }
    const cab = colunasDoCabecalho(l)
    if (cab) {
      colunas = cab
      ultimo = null
      continue
    }
    if (secao !== 'lancamentos' || !colunas) continue

    const c = separar(l, colunas)
    if (c.data && c.saldos.length && !c.valores.length && !c.natureza && !c.descricao) {
      saldos.push({ data: iso(c.data), centavos: centavos(c.saldos[0]), aposOrdem: movimentos.length })
      ultimo = null
      continue
    }
    if (!c.data) {
      // Continuação da natureza e/ou da descrição da linha de cima (mesma página, logo abaixo).
      if (ultimo && ultimo.pagina === l.pagina && ultimo.y - l.y <= 22 && !c.valores.length && !c.saldos.length) {
        const m = ultimo.mov
        if (c.natureza) m.natureza = `${m.natureza} ${c.natureza}`
        if (c.descricao) m.detalhe = `${m.detalhe} ${c.descricao}`
        m.descricao = `${m.natureza} ${m.detalhe}`.trim()
        ultimo.y = l.y
      }
      continue
    }
    const mov: Movimento = {
      ordem: movimentos.length,
      data: iso(c.data),
      natureza: c.natureza,
      detalhe: c.descricao,
      descricao: `${c.natureza} ${c.descricao}`.trim(),
      valorCentavos: c.valores[0] ? centavos(c.valores[0]) : 0,
      formaPagamento: formaPelaNatureza(c.natureza),
      confianca: c.valores.length === 1 ? 'ok' : 'incerta',
      motivo: c.valores.length === 0 ? 'Sem valor' : c.valores.length > 1 ? 'Mais de um valor na linha' : undefined,
      pagina: l.pagina,
    }
    movimentos.push(mov)
    ultimo = { mov, y: l.y, pagina: l.pagina }
  }

  // Cada linha de saldo cobre os movimentos listados logo depois dela, até a próxima linha de saldo.
  const blocos: BlocoDiario[] = saldos.map((s, i) => {
    const proximo = saldos[i + 1]
    const fim = proximo ? proximo.aposOrdem : movimentos.length
    return {
      data: s.data,
      saldoCentavos: s.centavos,
      saldoAnteriorCentavos: proximo?.centavos ?? null,
      ordens: movimentos.slice(s.aposOrdem, fim).map((m) => m.ordem),
    }
  })

  const valores = new Map(movimentos.map((m) => [m.ordem, m.valorCentavos]))
  for (const d of divergenciasDiarias(blocos, valores)) {
    for (const ordem of d.ordens) {
      const m = movimentos[ordem]
      if (m.confianca === 'ok') {
        m.confianca = 'incerta'
        m.motivo = `Saldo de ${d.data.slice(8)}/${d.data.slice(5, 7)} não bate (diferença de ${(Math.abs(d.diferencaCentavos) / 100).toFixed(2).replace('.', ',')})`
      }
    }
  }

  // Movimentos antes da primeira linha de saldo (o dia mais recente, ainda sem saldo) não podem ser conferidos.
  const semConferencia = saldos.length ? saldos[0].aposOrdem : movimentos.length
  for (const m of movimentos.slice(0, semConferencia)) {
    if (m.confianca === 'ok' && saldos.length) {
      m.confianca = 'incerta'
      m.motivo = 'Depois do último saldo do extrato: não dá para conferir'
    }
  }

  const ultimoSaldo = saldos.at(-1)
  const datas = movimentos.map((m) => m.data).sort()
  return {
    banco: 'itau',
    // Do mais antigo para o mais recente, como no resto do app.
    movimentos: [...movimentos].reverse().map(({ natureza: _n, detalhe: _d, ...m }) => m),
    saldoInicialCentavos: ultimoSaldo && ultimoSaldo.aposOrdem === movimentos.length ? ultimoSaldo.centavos : null,
    saldoFinalCentavos: saldos[0]?.centavos ?? null,
    periodoInicio: periodo ? `${periodo[3]}-${periodo[2]}-${periodo[1]}` : (datas[0] ?? null),
    periodoFim: periodo ? `${periodo[6]}-${periodo[5]}-${periodo[4]}` : (datas.at(-1) ?? null),
    blocos,
  }
}

export type Divergencia = { data: Data; diferencaCentavos: number; ordens: number[] }

/** Dias em que saldo anterior + movimentos ≠ saldo informado. Usa os valores atuais (inclusive corrigidos na revisão). */
export function divergenciasDiarias(blocos: BlocoDiario[], valorPorOrdem: Map<number, number>): Divergencia[] {
  return blocos
    .filter((b) => b.saldoAnteriorCentavos !== null)
    .map((b) => {
      const soma = b.ordens.reduce((a, o) => a + (valorPorOrdem.get(o) ?? 0), 0)
      return { data: b.data, diferencaCentavos: b.saldoAnteriorCentavos! + soma - b.saldoCentavos, ordens: b.ordens }
    })
    .filter((d) => d.diferencaCentavos !== 0)
}
