import type { LancamentoImportado, NovaRegra } from '../dados/repositorio'
import { chaveDaDescricao, sugerir, sugerirFatura, type Sugestao } from '../dominio/classificacao'
import type { Dados, Data, FormaPagamento, Lancamento, TipoLancamento } from '../dominio/tipos'
import type { MovimentoLido } from './generico'

// Estado de cada linha na tela de revisão e as regras para confirmar. Funções puras.

export type LinhaRevisao = {
  ordem: number
  incluir: boolean
  data: Data
  descricao: string
  valorCentavos: number
  formaPagamento: FormaPagamento
  tipo: TipoLancamento
  categoriaId: string
  investimentoId: string
  confianca: 'ok' | 'incerta'
  motivo?: string
  /** Já existe no app um lançamento igual (mesmo dia, valor e descrição). */
  duplicata: boolean
  /** Fatura que este pagamento de cartão quitou (só para "pagamento de fatura"). */
  faturaId: string
  /** De onde veio a classificação inicial, para mostrar ao usuário. */
  sugestao?: Sugestao
  /** Classificação sugerida no começo: se o usuário mudar, o app oferece "aplicar a futuros". */
  sugerido: Classificacao
  aplicarFuturos: boolean
}

export type Classificacao = Pick<LinhaRevisao, 'tipo' | 'categoriaId' | 'investimentoId'>

export const classificacaoMudou = (l: LinhaRevisao) =>
  l.tipo !== l.sugerido.tipo || l.categoriaId !== l.sugerido.categoriaId || l.investimentoId !== l.sugerido.investimentoId

export const TIPOS_DE_SAIDA: TipoLancamento[] = ['despesa', 'pagamento_fatura', 'aporte', 'transferencia_propria']
export const TIPOS_DE_ENTRADA: TipoLancamento[] = ['receita', 'estorno', 'retirada', 'transferencia_propria']

export function tiposPermitidos(valorCentavos: number): TipoLancamento[] {
  return valorCentavos < 0 ? TIPOS_DE_SAIDA : TIPOS_DE_ENTRADA
}

/** Ponto de partida: saída é despesa, entrada é receita. `aplicarSugestoes` refina com regras e palavras-chave. */
export function linhasIniciais(movimentos: MovimentoLido[]): LinhaRevisao[] {
  return movimentos.map((m) => {
    const tipo: TipoLancamento = m.valorCentavos < 0 ? 'despesa' : 'receita'
    return {
      ordem: m.ordem,
      incluir: m.valorCentavos !== 0,
      data: m.data,
      descricao: m.descricao,
      valorCentavos: m.valorCentavos,
      formaPagamento: m.formaPagamento ?? 'outro',
      tipo,
      categoriaId: '',
      investimentoId: '',
      confianca: m.confianca,
      motivo: m.motivo,
      duplicata: false,
      faturaId: '',
      sugerido: { tipo, categoriaId: '', investimentoId: '' },
      aplicarFuturos: false,
    }
  })
}

/** Aplica regras salvas, minhas contas e palavras-chave; para pagamentos de cartão, sugere a fatura. */
export function aplicarSugestoes(linhas: LinhaRevisao[], dados: Dados, hoje: Data): LinhaRevisao[] {
  const reservado = new Map<string, number>()
  return linhas.map((l) => {
    const s = l.valorCentavos ? sugerir(l.descricao, l.valorCentavos, dados) : null
    const tipo = s?.tipo ?? l.tipo
    const c: Classificacao = {
      tipo,
      categoriaId: tipo === 'despesa' || tipo === 'estorno' ? (s?.categoriaId ?? '') : '',
      investimentoId: tipo === 'aporte' || tipo === 'retirada' ? (s?.investimentoId ?? '') : '',
    }
    let faturaId = ''
    if (tipo === 'pagamento_fatura' && l.incluir) {
      const f = sugerirFatura(dados, -l.valorCentavos, l.data, hoje, reservado)
      if (f) {
        faturaId = f.id
        reservado.set(f.id, (reservado.get(f.id) ?? 0) - l.valorCentavos)
      }
    }
    return { ...l, ...c, sugerido: c, sugestao: s ?? undefined, faturaId }
  })
}

/** Marcar "aplicar a futuros" numa linha repete a classificação nas outras linhas com a mesma descrição. */
export function aplicarAsIguais(linhas: LinhaRevisao[], ordem: number): LinhaRevisao[] {
  const base = linhas.find((l) => l.ordem === ordem)
  if (!base) return linhas
  const chave = chaveDaDescricao(base.descricao)
  return linhas.map((l) =>
    l.ordem !== ordem && chaveDaDescricao(l.descricao) === chave && tiposPermitidos(l.valorCentavos).includes(base.tipo)
      ? { ...l, tipo: base.tipo, categoriaId: base.categoriaId, investimentoId: base.investimentoId }
      : l,
  )
}

/** Regras a gravar: uma por descrição marcada com "aplicar a futuros" (a última marcação vence). */
export function regrasDaRevisao(linhas: LinhaRevisao[]): NovaRegra[] {
  const porChave = new Map<string, NovaRegra>()
  for (const l of linhas.filter((x) => x.aplicarFuturos)) {
    const chave = chaveDaDescricao(l.descricao)
    if (!chave) continue
    porChave.set(chave, {
      padraoDescricao: chave,
      tipo: l.tipo,
      categoriaId: (l.tipo === 'despesa' || l.tipo === 'estorno') && l.categoriaId ? l.categoriaId : null,
      categoriaInvestimentoId: (l.tipo === 'aporte' || l.tipo === 'retirada') && l.investimentoId ? l.investimentoId : null,
    })
  }
  return [...porChave.values()]
}

/** Ao trocar o sinal (correção manual do valor), o tipo precisa continuar compatível. */
export function ajustarTipo(l: LinhaRevisao): LinhaRevisao {
  return tiposPermitidos(l.valorCentavos).includes(l.tipo) ? l : { ...l, tipo: l.valorCentavos < 0 ? 'despesa' : 'receita' }
}

/** O que impede salvar esta linha (só linhas incluídas), em poucas palavras. null = está tudo certo. */
export function problemaDaLinha(l: LinhaRevisao): string | null {
  if (!l.incluir) return null
  if (l.valorCentavos === 0) return 'Linha sem valor: informe o valor ou desmarque a linha.'
  if ((l.tipo === 'aporte' || l.tipo === 'retirada') && !l.investimentoId)
    return 'Escolha o investimento (ou crie um em Investimentos) ou mude o tipo da linha.'
  if (!tiposPermitidos(l.valorCentavos).includes(l.tipo)) return 'O tipo não combina com o sentido do valor (entrada ou saída).'
  return null
}

export type Validacao = { ok: true; lancamentos: LancamentoImportado[]; regras: NovaRegra[] } | { ok: false; erro: string; ordem?: number }

export function validarRevisao(linhas: LinhaRevisao[], periodoInicio: Data, periodoFim: Data): Validacao {
  if (!periodoInicio || !periodoFim) return { ok: false, erro: 'Informe o período do extrato.' }
  if (periodoFim < periodoInicio) return { ok: false, erro: 'O fim do período vem antes do início.' }
  const comProblema = linhas.filter((l) => problemaDaLinha(l))
  if (comProblema.length) {
    const [l] = comProblema
    const outras = comProblema.length > 1 ? ` (e mais ${comProblema.length - 1} ${comProblema.length === 2 ? 'linha' : 'linhas'} em vermelho)` : ''
    return { ok: false, ordem: l.ordem, erro: `"${l.descricao}": ${problemaDaLinha(l)}${outras}` }
  }
  const incluidas = linhas.filter((l) => l.incluir)

  return {
    ok: true,
    regras: regrasDaRevisao(linhas),
    lancamentos: incluidas.map((l) => ({
      data: l.data,
      descricaoOriginal: l.descricao,
      valorCentavos: l.valorCentavos,
      tipo: l.tipo,
      formaPagamento: l.formaPagamento,
      categoriaId: (l.tipo === 'despesa' || l.tipo === 'estorno') && l.categoriaId ? l.categoriaId : null,
      categoriaInvestimentoId: l.tipo === 'aporte' || l.tipo === 'retirada' ? l.investimentoId : null,
      confianca: l.confianca,
      faturaId: l.tipo === 'pagamento_fatura' && l.faturaId ? l.faturaId : null,
    })),
  }
}

/** Importações já feitas que cobrem algum dia do período: pode haver lançamentos repetidos. */
export function importacoesSobrepostas(dados: Dados, inicio: Data, fim: Data) {
  return dados.importacoes.filter((i) => i.periodoInicio <= fim && inicio <= i.periodoFim)
}

/** Lançamentos digitados à mão dentro do período: podem ser os mesmos que estão no extrato. */
export function manuaisNoPeriodo(dados: Dados, inicio: Data, fim: Data) {
  return dados.lancamentos.filter((l) => !l.importacaoId && inicio <= l.data && l.data <= fim)
}

/** Descrição comparável: sem acentos, maiúsculas, espaços simples. */
export const descricaoNormalizada = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()

const chave = (data: Data, valor: number, descricao: string) => `${data}|${valor}|${descricaoNormalizada(descricao)}`

/**
 * Marca possíveis duplicatas comparando QUANTIDADES, não só presença: se o app já tem 2 ocorrências de
 * (dia, valor, descrição) e o extrato traz 3, as 2 primeiras são marcadas e a terceira entra como nova.
 * Assim duas compras iguais no mesmo dia continuam valendo. Marcadas começam desmarcadas (o usuário pode reverter).
 */
export function marcarDuplicatas(linhas: LinhaRevisao[], existentes: Lancamento[]): LinhaRevisao[] {
  const jaNoApp = new Map<string, number>()
  for (const l of existentes) {
    const k = chave(l.data, l.valorCentavos, l.descricaoOriginal)
    jaNoApp.set(k, (jaNoApp.get(k) ?? 0) + 1)
  }
  return linhas.map((l) => {
    const k = chave(l.data, l.valorCentavos, l.descricao)
    const restantes = jaNoApp.get(k) ?? 0
    if (restantes === 0) return l
    jaNoApp.set(k, restantes - 1)
    return { ...l, duplicata: true, incluir: false }
  })
}
