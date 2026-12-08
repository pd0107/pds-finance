import { estadoDaFatura } from './calculos'
import { mesDe, somarMeses } from './dinheiro'
import type { Dados, Data, Fatura, TipoLancamento } from './tipos'

// Classificação sugerida, só com regras locais (nada sai do aparelho). Ordem de prioridade:
//   (a) regras salvas com "aplicar a futuros";
//   (b) favorecidos marcados como "minha conta" (transferência própria) ou "investimento" (aporte/retirada);
//   (c) palavras-chave (tipo e, se você tiver a categoria com esse nome, a categoria);
//   (d) nada: saída vira despesa "A classificar", entrada vira receita.
// Pix é só a forma de pagamento: o tipo depende do destino.

export type OrigemSugestao = 'regra' | 'minha_conta' | 'investimento' | 'palavra'

export type Sugestao = {
  tipo?: TipoLancamento
  categoriaId?: string
  investimentoId?: string
  origem: OrigemSugestao
  explicacao: string
}

/** Descrição comparável: sem acentos, maiúsculas, sem números (datas, CNPJ, códigos) nem pontuação. */
export function chaveDaDescricao(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/\s+/)
    .filter((t) => !/\d/.test(t))
    .join(' ')
    .replace(/[^A-Z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const SAIDA: TipoLancamento[] = ['despesa', 'pagamento_fatura', 'aporte', 'transferencia_propria']
const ENTRADA: TipoLancamento[] = ['receita', 'estorno', 'retirada', 'transferencia_propria']
export const tipoCompativel = (tipo: TipoLancamento, valorCentavos: number) => (valorCentavos < 0 ? SAIDA : ENTRADA).includes(tipo)

const contemPalavras = (chave: string, trecho: string) => ` ${chave} `.includes(` ${trecho} `)

type RegraPalavra = { padrao: RegExp; sentido: 'saida' | 'entrada'; tipo: TipoLancamento; explicacao: string }

const TIPOS_POR_PALAVRA: RegraPalavra[] = [
  { padrao: /\b(PAGAMENTO DE FATURA|FATURA PAGA|PAGAMENTO FATURA|PAGTO FATURA)\b/, sentido: 'saida', tipo: 'pagamento_fatura', explicacao: 'Parece pagamento de fatura' },
  { padrao: /\b(APLICACAO|APLICACAO COFRINHOS|INVESTIMENTO)\b/, sentido: 'saida', tipo: 'aporte', explicacao: 'Parece aplicação' },
  { padrao: /\bRESGATE\b/, sentido: 'entrada', tipo: 'retirada', explicacao: 'Parece resgate de investimento' },
  { padrao: /\b(ESTORNO|DEVOLUCAO DE COMPRA)\b/, sentido: 'entrada', tipo: 'estorno', explicacao: 'Parece estorno' },
]

/** Palavras que indicam a categoria. Só valem se você tiver uma categoria com um destes nomes. */
const CATEGORIAS_POR_PALAVRA: { nomes: string[]; palavras: RegExp }[] = [
  { nomes: ['MERCADO', 'SUPERMERCADO'], palavras: /\b(SUPERMERCADO|MERCADO|HORTIFRUTI|ATACADAO|ASSAI|CARREFOUR|SACOLAO)\b/ },
  {
    nomes: ['RESTAURANTES', 'RESTAURANTE', 'ALIMENTACAO', 'COMIDA', 'LANCHES'],
    palavras: /\b(RESTAURANTE|RESTAURANTES|IFOOD|LANCHONETE|LANCHES|PIZZARIA|PADARIA|CONFEITARIA|CAFE|COFFEE|BOTECO|HAMBURGUERIA)\b/,
  },
  { nomes: ['TRANSPORTE', 'COMBUSTIVEL', 'CARRO'], palavras: /\b(POSTO|COMBUSTIVEL|UBER|ESTACIONAMENTO|PARK|METRO|ONIBUS|PEDAGIO)\b/ },
  { nomes: ['SAUDE', 'FARMACIA'], palavras: /\b(FARMACIA|DROGARIA|DROGASIL|PACHECO|CLINICA|LABORATORIO)\b/ },
  { nomes: ['TARIFAS', 'TARIFAS BANCARIAS', 'BANCO'], palavras: /\b(TARIFA|CESTA|ANUIDADE)\b/ },
  { nomes: ['ASSINATURAS', 'STREAMING'], palavras: /\b(NETFLIX|SPOTIFY|DISNEY|PRIME VIDEO|YOUTUBE PREMIUM|DEEZER)\b/ },
]

function categoriaPorPalavra(chave: string, dados: Dados): string | undefined {
  const minhas = dados.categorias.filter((c) => !c.arquivadaEm).map((c) => ({ id: c.id, nome: chaveDaDescricao(c.nome) }))
  for (const grupo of CATEGORIAS_POR_PALAVRA) {
    if (!grupo.palavras.test(chave)) continue
    const minha = minhas.find((c) => grupo.nomes.includes(c.nome))
    if (minha) return minha.id
  }
  return undefined
}

export function sugerir(descricao: string, valorCentavos: number, dados: Dados): Sugestao | null {
  const chave = chaveDaDescricao(descricao)

  // (a) Regra salva para esta descrição.
  const regra = dados.regras.find((r) => r.padraoDescricao === chave)
  if (regra) {
    const tipo = regra.tipo && tipoCompativel(regra.tipo, valorCentavos) ? regra.tipo : undefined
    return {
      tipo,
      categoriaId: regra.categoriaId ?? undefined,
      investimentoId: regra.categoriaInvestimentoId ?? undefined,
      origem: 'regra',
      explicacao: 'Regra salva',
    }
  }

  // (b) Favorecido conhecido: o nome aparece na descrição.
  const fav = dados.favorecidos
    .filter((f) => f.papel !== 'comum')
    .sort((x, y) => y.nome.length - x.nome.length)
    .find((f) => contemPalavras(chave, chaveDaDescricao(f.nome)))
  if (fav?.papel === 'minha_conta') {
    return { tipo: 'transferencia_propria', origem: 'minha_conta', explicacao: `${fav.nome} é uma conta sua` }
  }
  if (fav?.papel === 'investimento') {
    const inv = dados.categoriasInvestimento.find((c) => !c.arquivadaEm && chaveDaDescricao(c.nome) === chaveDaDescricao(fav.nome))
    return {
      tipo: valorCentavos < 0 ? 'aporte' : 'retirada',
      investimentoId: inv?.id,
      origem: 'investimento',
      explicacao: `${fav.nome} é um investimento`,
    }
  }

  // (c) Palavras-chave.
  const porTipo = TIPOS_POR_PALAVRA.find((p) => p.padrao.test(chave) && (p.sentido === 'saida') === valorCentavos < 0)
  const tipo = porTipo?.tipo ?? (valorCentavos < 0 ? 'despesa' : 'receita')
  const categoriaId = tipo === 'despesa' || tipo === 'estorno' ? categoriaPorPalavra(chave, dados) : undefined
  if (porTipo || categoriaId) {
    return { tipo, categoriaId, origem: 'palavra', explicacao: porTipo?.explicacao ?? 'Pela descrição' }
  }
  return null
}

/**
 * Fatura sugerida para um pagamento de cartão: a fatura em aberto cujo saldo é exatamente o valor pago
 * (a de vencimento mais próximo da data do pagamento); senão, a única fatura em aberto do mês do pagamento
 * ou do anterior que comporte o valor. `reservado` desconta o que outras linhas da mesma revisão já vão pagar.
 */
export function sugerirFatura(
  dados: Dados,
  valorPagoCentavos: number,
  data: Data,
  hoje: Data,
  reservado: Map<string, number> = new Map(),
): Fatura | undefined {
  const abertas = dados.faturas
    .map((f) => ({ f, saldo: estadoDaFatura(f, dados, hoje).saldoAPagarCentavos - (reservado.get(f.id) ?? 0) }))
    .filter((x) => x.saldo > 0)
  const distancia = (f: Fatura) => Math.abs(new Date(f.vencimento ?? `${f.mesReferencia}-15`).getTime() - new Date(data).getTime())
  const exatas = abertas.filter((x) => x.saldo === valorPagoCentavos).sort((a, b) => distancia(a.f) - distancia(b.f))
  if (exatas.length) return exatas[0].f
  const mes = mesDe(data)
  const proximas = abertas.filter((x) => (x.f.mesReferencia === mes || x.f.mesReferencia === somarMeses(mes, -1)) && x.saldo >= valorPagoCentavos)
  return proximas.length === 1 ? proximas[0].f : undefined
}
