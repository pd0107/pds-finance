// Do texto solto do PDF para linhas: agrupa os trechos pela altura na página e ordena da esquerda para a direita.
// Funções puras, sem pdf.js: testadas em tests/unidade/importacao.test.ts.

/** Um trecho de texto do PDF com a sua posição. y cresce de baixo para cima (padrão do PDF). */
export type ItemTexto = { texto: string; x: number; y: number; largura: number; pagina: number }

export type Celula = { texto: string; x: number }
export type Linha = { pagina: number; y: number; celulas: Celula[]; texto: string }

const TOLERANCIA_Y = 2.5

export function montarLinhas(itens: ItemTexto[]): Linha[] {
  const linhas: Linha[] = []
  const porPagina = new Map<number, ItemTexto[]>()
  for (const i of itens) {
    if (!i.texto.trim()) continue
    porPagina.set(i.pagina, [...(porPagina.get(i.pagina) ?? []), i])
  }
  for (const pagina of [...porPagina.keys()].sort((a, b) => a - b)) {
    // De cima para baixo; na mesma altura, da esquerda para a direita.
    const ordenados = porPagina.get(pagina)!.sort((a, b) => b.y - a.y || a.x - b.x)
    const grupos: ItemTexto[][] = []
    for (const item of ordenados) {
      const atual = grupos.at(-1)
      if (atual && Math.abs(atual[0].y - item.y) <= TOLERANCIA_Y) atual.push(item)
      else grupos.push([item])
    }
    for (const g of grupos) {
      g.sort((a, b) => a.x - b.x)
      // Trechos colados (sem espaço visível entre eles) formam uma célula só.
      const celulas: Celula[] = []
      let fimAnterior = -Infinity
      for (const item of g) {
        const ultima = celulas.at(-1)
        if (ultima && item.x - fimAnterior < 1.5) ultima.texto += item.texto
        else celulas.push({ texto: item.texto, x: item.x })
        fimAnterior = item.x + item.largura
      }
      for (const c of celulas) c.texto = c.texto.replace(/\s+/g, ' ').trim()
      const limpas = celulas.filter((c) => c.texto)
      linhas.push({ pagina, y: g[0].y, celulas: limpas, texto: limpas.map((c) => c.texto).join(' ') })
    }
  }
  return linhas
}

const normalizarParaComparar = (t: string) => t.toUpperCase().replace(/\d/g, '#').replace(/\s+/g, ' ').trim()

/**
 * Remove cabeçalhos e rodapés: linhas que se repetem em todas as páginas (números trocados por #)
 * e contadores de página. A primeira ocorrência fica, porque o cabeçalho costuma trazer o período.
 */
export function removerRepetidas(linhas: Linha[], temValor: (texto: string) => boolean): Linha[] {
  const paginas = new Set(linhas.map((l) => l.pagina))
  const semContador = linhas.filter((l) => !/^p[áa]g(ina)?\.?\s*\d+(\s*(de|\/)\s*\d+)?$/i.test(l.texto))
  if (paginas.size < 2) return semContador
  const ocorrencias = new Map<string, Set<number>>()
  for (const l of semContador) {
    const chave = normalizarParaComparar(l.texto)
    ocorrencias.set(chave, (ocorrencias.get(chave) ?? new Set()).add(l.pagina))
  }
  const primeiraPagina = Math.min(...paginas)
  return semContador.filter((l) => {
    const emTodas = ocorrencias.get(normalizarParaComparar(l.texto))!.size === paginas.size
    return !emTodas || temValor(l.texto) || l.pagina === primeiraPagina
  })
}

/** PDF digitalizado (imagem) quase não tem texto extraível. */
export function pareceEscaneado(itens: ItemTexto[], paginas: number): boolean {
  const caracteres = itens.reduce((a, i) => a + i.texto.replace(/\s/g, '').length, 0)
  return paginas === 0 || caracteres / paginas < 30
}
