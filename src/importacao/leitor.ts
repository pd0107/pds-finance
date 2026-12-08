import type { ItemTexto } from './linhas'

// Leitura do PDF NO APARELHO, com pdf.js. O arquivo nunca é enviado: só o texto extraído
// é usado aqui, e ao servidor vão apenas os lançamentos confirmados, o período, os saldos e o hash.

export class SenhaNecessaria extends Error {
  incorreta: boolean
  constructor(incorreta: boolean) {
    super(incorreta ? 'Senha do PDF incorreta.' : 'Este PDF tem senha.')
    this.incorreta = incorreta
  }
}

export class PdfInvalido extends Error {
  constructor() {
    super('Não foi possível ler este arquivo. Confira se é um PDF.')
  }
}

/** SHA-256 do arquivo, em hexadecimal. Identifica o arquivo sem guardar o conteúdo. */
export async function hashDoArquivo(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

type ModuloPdf = typeof import('pdfjs-dist')

export async function extrairTexto(bytes: ArrayBuffer, senha?: string): Promise<{ itens: ItemTexto[]; paginas: number }> {
  // Carregado só quando necessário, para não pesar na abertura do app.
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  return extrairCom(pdfjs, bytes, senha)
}

/** Separado do carregamento do pdf.js para poder ser testado no Node com a versão "legacy". */
export async function extrairCom(pdfjs: ModuloPdf, bytes: ArrayBuffer, senha?: string): Promise<{ itens: ItemTexto[]; paginas: number }> {
  // pdf.js transfere o buffer para o worker: passa uma cópia para o original continuar disponível.
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(bytes.slice(0)), password: senha })
  let doc
  try {
    doc = await tarefa.promise
  } catch (e) {
    const nome = (e as { name?: string }).name
    const codigo = (e as { code?: number }).code
    if (nome === 'PasswordException') throw new SenhaNecessaria(codigo === pdfjs.PasswordResponses.INCORRECT_PASSWORD)
    throw new PdfInvalido()
  }

  const itens: ItemTexto[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n)
    const conteudo = await pagina.getTextContent()
    for (const item of conteudo.items) {
      if (!('str' in item)) continue
      const [, , , , x, y] = item.transform
      itens.push({ texto: item.str, x, y, largura: item.width, pagina: n })
    }
  }
  const paginas = doc.numPages
  await tarefa.destroy()
  return { itens, paginas }
}
