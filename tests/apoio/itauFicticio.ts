import { gerarPdf, type Texto } from './gerarPdf.ts'

// Réplica FICTÍCIA do layout do extrato de conta corrente do Itaú (posições e tamanhos de fonte
// medidos na amostra). Nomes, valores e saldos são inventados.

export type MovFicticio = {
  data: string // AAAA-MM-DD
  natureza: string
  natureza2?: string // continuação da natureza na linha de baixo
  descricao: string
  descricao2?: string // continuação da descrição
  valor: number // centavos, com sinal
  /** Valor impresso diferente do real (para simular uma linha lida errado). */
  valorImpresso?: number
}

const br = (iso: string) => iso.split('-').reverse().join('/')
const reais = (c: number) => {
  const s = (Math.abs(c) / 100).toFixed(2).split('.')
  return `${c < 0 ? '-' : ''}${s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${s[1]}`
}
const direita = (texto: string, borda: number) => Math.round(borda - texto.length * 5.6)

export const MOVIMENTOS_FICTICIOS: MovFicticio[] = [
  { data: '2026-11-05', natureza: 'PIX RECEBIDO', descricao: 'JOAO EXEMPLO', valor: 7700 },
  { data: '2026-11-05', natureza: 'MENSALIDADE', descricao: 'MENSAL PACOTE', descricao2: 'NOV/26', valor: -4050 },
  { data: '2026-11-06', natureza: 'COMPRA DÉBITO', descricao: 'PADARIA BOM PÃO', valor: -1800 },
  { data: '2026-11-06', natureza: 'COMPRA DÉBITO', descricao: 'PADARIA BOM PÃO', valor: -1800 }, // duas compras iguais no mesmo dia
  { data: '2026-11-07', natureza: 'PAGAMENTO DE PIX QR', natureza2: 'CODE', descricao: 'MERCADO EXEMPLO', descricao2: 'COMERCIO LTDA', valor: -8067 },
  { data: '2026-11-07', natureza: 'RENDIMENTOS', descricao: 'REND PAGO APLIC AUT', descricao2: 'MAIS', valor: 1 },
  // 08 e 09/11 são fim de semana: sem linha de saldo, somam no dia 10.
  { data: '2026-11-08', natureza: 'PIX ENVIADO', descricao: 'MARIA DE TESTE DA', descricao2: 'SILVA', valor: -500 },
  { data: '2026-11-09', natureza: 'PIX DEVOLVIDO', descricao: 'FULANO DE TAL', valor: -1370 },
  { data: '2026-11-10', natureza: 'ENTRADA', descricao: 'PAGTO SALÁRIOS', valor: 200000 },
  { data: '2026-11-10', natureza: 'PAGAMENTO DE FATURA', descricao: 'FATURA PAGA LOJA TESTE', valor: -43591 },
  { data: '2026-11-10', natureza: 'SAÍDA', descricao: 'APLICACAO COFRINHOS', valor: -20000 },
  { data: '2026-11-11', natureza: 'PAGAMENTO DE BOLETO', descricao: 'CONSORCIO EXEMPLO', valor: -58360 },
  { data: '2026-11-11', natureza: 'DÉBITO AUTOMÁTICO', descricao: 'ENERGIA EXEMPLO', valor: -16743 },
  { data: '2026-11-12', natureza: 'PIX AUTOMÁTICO', descricao: 'ASSINATURA EXEMPLO', valor: -10340 },
  { data: '2026-11-12', natureza: 'COMPRA DÉBITO', descricao: 'POSTO EXEMPLO', valor: -5000 },
]

export type OpcoesExtrato = {
  movimentos?: MovFicticio[]
  inicio?: string
  fim?: string
  saldoAnterior?: number
  /** Datas sem linha de saldo (fins de semana). */
  semSaldo?: string[]
}

export function extratoItauFicticio(op: OpcoesExtrato = {}): Uint8Array {
  const movimentos = op.movimentos ?? MOVIMENTOS_FICTICIOS
  const inicio = op.inicio ?? '2026-11-05'
  const fim = op.fim ?? '2026-11-13'
  const semSaldo = new Set(op.semSaldo ?? ['2026-11-08', '2026-11-09'])
  let saldo = op.saldoAnterior ?? 150000
  const diaAnterior = new Date(`${inicio}T00:00:00Z`)
  diaAnterior.setUTCDate(diaAnterior.getUTCDate() - 1)

  // Agrupa dias até o próximo dia com linha de saldo.
  type Grupo = { saldoData: string; saldo: number; movs: MovFicticio[] }
  const grupos: Grupo[] = []
  let pendentes: MovFicticio[] = []
  const datas = [...new Set(movimentos.map((m) => m.data))].sort()
  for (const d of datas) {
    const doDia = movimentos.filter((m) => m.data === d)
    pendentes.push(...doDia)
    saldo += doDia.reduce((a, m) => a + m.valor, 0)
    if (!semSaldo.has(d) || d === datas.at(-1)) {
      grupos.push({ saldoData: d, saldo, movs: pendentes })
      pendentes = []
    }
  }

  const paginas: Texto[][] = []
  let pagina: Texto[] = []
  let y = 0
  const cabecalhoColunas = (yy: number) => {
    pagina.push(
      { x: 40, y: yy, texto: 'Data', tamanho: 12 },
      { x: 100, y: yy, texto: 'Lançamentos', tamanho: 12 },
      { x: 256, y: yy, texto: 'Descrição', tamanho: 12 },
      { x: 416, y: yy, texto: 'Valor (R$)', tamanho: 12 },
      { x: 500, y: yy, texto: 'Saldo (R$)', tamanho: 12 },
    )
  }
  const novaPagina = () => {
    paginas.push((pagina = []))
    cabecalhoColunas(783)
    y = 756
  }
  const garantir = (altura: number) => {
    if (y - altura < 60) novaPagina()
  }

  // Página 1: cabeçalho, saldo, lançamentos futuros.
  paginas.push(pagina)
  pagina.push(
    { x: 407, y: 795, texto: 'CLIENTE FICTICIO DE TESTE', tamanho: 9 },
    { x: 340, y: 780, texto: 'agência: 0000', tamanho: 9 },
    { x: 491, y: 780, texto: 'conta: 00000-0', tamanho: 9 },
    { x: 40, y: 721, texto: 'Saldo em conta', tamanho: 11 },
    { x: 40, y: 703, texto: `R$ ${reais(saldo)}`, tamanho: 11 },
    { x: 40, y: 537, texto: 'Extrato conta corrente', tamanho: 20 },
    { x: 40, y: 513, texto: `Período de visualização: ${br(inicio)} até ${br(fim)}`, tamanho: 11 },
    { x: 412, y: 513, texto: `Emitido em: ${br(fim)} 10:00:00`, tamanho: 11 },
    { x: 40, y: 453, texto: 'Lançamentos futuros', tamanho: 20 },
    { x: 40, y: 423, texto: 'Saídas futuras', tamanho: 16 },
  )
  cabecalhoColunas(390)
  pagina.push(
    { x: 40, y: 363, texto: '20/11/2026', tamanho: 11 },
    { x: direita('-99,90', 470), y: 363, texto: '-99,90', tamanho: 12 },
    { x: 100, y: 363, texto: 'AGENDAMENTO', tamanho: 12 },
    { x: 256, y: 363, texto: 'BOLETO FUTURO EXEMPLO', tamanho: 12 },
    { x: 40, y: 290, texto: 'Lançamentos', tamanho: 20 },
  )
  cabecalhoColunas(256)
  y = 228

  for (const g of [...grupos].reverse()) {
    garantir(25)
    const s = reais(g.saldo)
    pagina.push({ x: 40, y, texto: br(g.saldoData), tamanho: 11 }, { x: direita(s, 560), y, texto: s, tamanho: 12 })
    y -= 25
    for (const m of [...g.movs].reverse()) {
      const duasLinhas = !!(m.natureza2 || m.descricao2)
      garantir(duasLinhas ? 42 : 25)
      const v = reais(m.valorImpresso ?? m.valor)
      // Como no original, o valor às vezes vem antes e às vezes depois das outras colunas no fluxo do PDF.
      pagina.push(
        { x: 40, y, texto: br(m.data), tamanho: 11 },
        { x: direita(v, 470), y, texto: v, tamanho: 12 },
        { x: 100, y, texto: m.natureza, tamanho: 12 },
        { x: 256, y, texto: m.descricao, tamanho: 12 },
      )
      if (duasLinhas) {
        if (m.natureza2) pagina.push({ x: 100, y: y - 17, texto: m.natureza2, tamanho: 12 })
        if (m.descricao2) pagina.push({ x: 256, y: y - 17, texto: m.descricao2, tamanho: 12 })
        y -= 17
      }
      y -= 25
    }
  }
  garantir(25)
  const sa = reais(op.saldoAnterior ?? 150000)
  pagina.push({ x: 40, y, texto: br(diaAnterior.toISOString().slice(0, 10)), tamanho: 11 }, { x: direita(sa, 560), y, texto: sa, tamanho: 12 })

  garantir(150)
  y -= 56
  pagina.push(
    { x: 40, y, texto: 'Posição consolidada', tamanho: 20 },
    { x: 40, y: y - 34, texto: 'Descrição', tamanho: 12 },
    { x: 525, y: y - 34, texto: 'Valor', tamanho: 12 },
    { x: 40, y: y - 62, texto: '(=) saldo total disponível', tamanho: 12 },
    { x: 500, y: y - 62, texto: `R$ ${reais(saldo)}`, tamanho: 12 },
  )
  paginas.push([
    { x: 40, y: 786, texto: 'Limites', tamanho: 20 },
    { x: 40, y: 695, texto: 'Saldo', tamanho: 12 },
    { x: 500, y: 695, texto: `R$ ${reais(saldo)}`, tamanho: 12 },
    { x: 40, y: 351, texto: 'Consultas, informações e serviços transacionais, acesse o site do banco ou ligue 0000 0000.', tamanho: 10 },
  ])
  return gerarPdf(paginas)
}
