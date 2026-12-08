// Gera PDFs fictícios mínimos (texto em Helvetica) para testar a importação sem nenhum extrato real.

export type Texto = { x: number; y: number; texto: string; tamanho?: number }

/** Latin-1 com escapes: permite acentos (WinAnsiEncoding) sem depender de fontes embutidas. */
function literal(t: string): string {
  let r = ''
  for (const ch of t) {
    const c = ch.charCodeAt(0)
    if (ch === '(' || ch === ')' || ch === '\\') r += '\\' + ch
    else if (c < 128) r += ch
    else if (c < 256) r += '\\' + c.toString(8).padStart(3, '0')
    else r += '?'
  }
  return `(${r})`
}

/** Cada elemento de `paginas` é a lista de textos de uma página (A4: 595 x 842, y de baixo para cima). */
export function gerarPdf(paginas: Texto[][]): Uint8Array {
  const objetos: string[] = []
  const add = (conteudo: string) => objetos.push(conteudo) // número = índice + 1

  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('') // páginas: preenchido depois
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  for (const textos of paginas) {
    const fluxo = textos.map((t) => `BT /F1 ${t.tamanho ?? 9} Tf ${t.x} ${t.y} Td ${literal(t.texto)} Tj ET`).join('\n')
    add(`<< /Length ${Buffer.byteLength(fluxo, 'latin1')} >>\nstream\n${fluxo}\nendstream`)
    const conteudo = objetos.length
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${conteudo} 0 R >>`)
    kids.push(objetos.length)
  }
  objetos[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  objetos.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new Uint8Array(Buffer.from(pdf, 'latin1'))
}

/** Extrato fictício de novembro/2026 no layout "data · descrição · valor · saldo", em 2 páginas. */
export function extratoFicticio(): Uint8Array {
  const cabecalho = (pagina: number): Texto[] => [
    { x: 40, y: 800, texto: 'BANCO EXEMPLO S.A. - Extrato de conta corrente', tamanho: 11 },
    { x: 40, y: 785, texto: 'Agência 0000 Conta 00000-0' },
    { x: 40, y: 770, texto: 'Período: 01/11/2026 a 30/11/2026' },
    { x: 40, y: 40, texto: 'Central de atendimento 0800 000 0000' },
    { x: 500, y: 40, texto: `Página ${pagina} de 2` },
  ]
  const linha = (y: number, data: string, desc: string, valor: string, saldo?: string): Texto[] => [
    { x: 40, y, texto: data },
    { x: 100, y, texto: desc },
    { x: 400, y, texto: valor },
    ...(saldo ? [{ x: 490, y, texto: saldo }] : []),
  ]
  return gerarPdf([
    [
      ...cabecalho(1),
      { x: 40, y: 740, texto: 'Data' }, { x: 100, y: 740, texto: 'Lançamento' }, { x: 400, y: 740, texto: 'Valor (R$)' }, { x: 490, y: 740, texto: 'Saldo (R$)' },
      ...linha(720, '31/10', 'SALDO ANTERIOR', '', '2.000,00'),
      ...linha(705, '03/11', 'PIX RECEBIDO SALARIO EMPRESA', '5.000,00'),
      ...linha(690, '05/11', 'DEBITO SUPERMERCADO BOA COMPRA', '-200,00'),
      ...linha(675, '08/11', 'PIX ENVIADO CORRETORA EXEMPLO', '-500,00'),
      ...linha(660, '10/11', 'PAGAMENTO FATURA CARTAO', '-1.000,00', '5.300,00'),
      ...linha(645, '12/11', 'PADARIA BOM PÃO', '-18,00'),
      { x: 100, y: 633, texto: 'COMPRA NO DEBITO' }, // continuação da descrição
      ...linha(615, '12/11', 'PADARIA BOM PÃO', '-18,00'),
    ],
    [
      ...cabecalho(2),
      ...linha(720, '20/11', 'ESTORNO SUPERMERCADO BOA COMPRA', '20,00'),
      ...linha(705, '25/11', 'TARIFA PACOTE SERVICOS', '-45,90'),
      ...linha(690, '28/11', 'TRANSFERENCIA ILEGIVEL', '?'), // linha sem valor: deve ficar incerta
      ...linha(670, '30/11', 'SALDO FINAL', '', '5.238,10'),
    ],
  ])
}

/** PDF de uma página sem nenhum texto, como um extrato escaneado (imagem). */
export const pdfSemTexto = () => gerarPdf([[]])
