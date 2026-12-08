// Banco de DEMONSTRAÇÃO: substitui o cliente do Supabase no build `--mode demo` (ver vite.config.ts).
// Tudo fica no navegador de quem visita (localStorage); não há servidor nem senha, e começa vazio.
// Repete as regras do banco de verdade (supabase/migrations) que o app usa: nomes únicos,
// checks de lançamento, vínculos de pagamento, exclusões em cascata e a importação atômica.

import { dadosExemplo } from './dadosExemplo.ts'
import { tabelasVazias, type Tabelas, type Linha } from './tabelas.ts'

export type ErroDemo = { message: string; code?: string }
type Resposta = { data: any; error: ErroDemo | null }

type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const CHAVE = 'pds-finance-dados-v2'
const CHAVE_EXEMPLO = 'pds-finance-exemplo'

export const vendoExemplo = (armazenamento: Armazenamento) => armazenamento.getItem(CHAVE_EXEMPLO) !== null

/** Preenche com o exemplo SÓ se não houver nada salvo: nunca sobrescreve dados de quem usa. */
export function carregarExemplo(armazenamento: Armazenamento, hoje = new Date()): boolean {
  const guardado = armazenamento.getItem(CHAVE)
  if (guardado && Object.values(JSON.parse(guardado) as Tabelas).some((linhas) => linhas.length > 0)) return false
  armazenamento.setItem(CHAVE, JSON.stringify(dadosExemplo(hoje)))
  armazenamento.setItem(CHAVE_EXEMPLO, '1')
  return true
}

function falha(message: string, code?: string): never {
  throw { message, code } satisfies ErroDemo
}

const normal = (v: unknown) => String(v ?? '').trim().toLowerCase()
const novoId = () => crypto.randomUUID()

const PADRAO: Record<string, Linha> = {
  categoria: { arquivada_em: null },
  categoria_investimento: { arquivada_em: null, indicador: 'saldo' },
  favorecido: { papel: 'comum' },
  cartao: { final: null, dia_fechamento: null, dia_vencimento: null, arquivado_em: null },
  recorrencia: { cartao_id: null, categoria_id: null, ativa: true },
  importacao: { saldo_inicial_centavos: null, saldo_final_centavos: null },
  lancamento: {
    importacao_id: null, forma_pagamento: 'outro', categoria_id: null, favorecido_id: null, recorrencia_id: null,
    categoria_investimento_id: null, estorno_de_id: null, confianca: 'ok', origem: 'manual', observacao: null,
  },
  fatura: { vencimento: null },
  compra_cartao: { categoria_id: null, recorrencia_id: null, estorno_de_id: null },
  pagamento_fatura: {},
  regra: { favorecido_id: null, padrao_descricao: null, tipo: null, categoria_id: null, categoria_investimento_id: null },
}

function validar(t: Tabelas, tabela: string, linha: Linha) {
  const outras = t[tabela].filter((r) => r.id !== linha.id)
  const repetido = (campos: (r: Linha) => string) => outras.some((r) => campos(r) === campos(linha))

  if ((tabela === 'categoria' || tabela === 'categoria_investimento') && repetido((r) => normal(r.nome)))
    falha('duplicate key value violates unique constraint', '23505')
  if (tabela === 'favorecido' && repetido((r) => String(r.nome_normalizado))) falha('duplicate key value', '23505')
  if (tabela === 'fatura' && repetido((r) => `${r.cartao_id}|${r.mes_referencia}`)) falha('fatura_cartao_id_mes_referencia_key', '23505')
  if (tabela === 'importacao' && repetido((r) => String(r.hash_arquivo))) falha('importacao_user_id_hash_arquivo_key', '23505')

  if (tabela === 'lancamento') {
    const valor = Number(linha.valor_centavos)
    const tipo = String(linha.tipo)
    const sentidoOk =
      (['despesa', 'aporte', 'pagamento_fatura'].includes(tipo) && valor < 0) ||
      (['receita', 'retirada', 'estorno'].includes(tipo) && valor > 0) ||
      (tipo === 'transferencia_propria' && valor !== 0)
    if (!sentidoOk) falha('lancamento_tipo_sentido_check', '23514')
    if ((tipo === 'aporte' || tipo === 'retirada') && !linha.categoria_investimento_id) falha('lancamento_investimento_check', '23514')
    const vinculado = soma(t.pagamento_fatura.filter((p) => p.lancamento_id === linha.id))
    if (vinculado > 0 && (tipo !== 'pagamento_fatura' || -valor < vinculado)) falha('lancamento_tem_vinculo', '23514')
  }

  if (tabela === 'pagamento_fatura') {
    const lanc = t.lancamento.find((l) => l.id === linha.lancamento_id)
    if (lanc?.tipo !== 'pagamento_fatura') falha('vinculo_exige_pagamento_fatura', '23514')
    if (repetido((r) => `${r.lancamento_id}|${r.fatura_id}`)) falha('duplicate key value', '23505')
    const jaVinculado = soma(outras.filter((p) => p.lancamento_id === linha.lancamento_id))
    if (jaVinculado + Number(linha.valor_centavos) > -Number(lanc!.valor_centavos)) falha('vinculo_excede_pagamento', '23514')
  }
}

const soma = (linhas: Linha[]) => linhas.reduce((a, r) => a + Number(r.valor_centavos), 0)

/** Exclui com as mesmas cascatas e bloqueios das chaves estrangeiras. */
function excluir(t: Tabelas, tabela: string, ids: Set<unknown>) {
  const usa = (outra: string, campo: string) => t[outra].some((r) => ids.has(r[campo]))
  if (tabela === 'cartao' && (usa('fatura', 'cartao_id') || usa('recorrencia', 'cartao_id'))) falha('fatura_cartao_id_user_id_fkey', '23503')

  const apagarOnde = (outra: string, campo: string) => {
    const filhos = new Set(t[outra].filter((r) => ids.has(r[campo])).map((r) => r.id))
    if (filhos.size) excluir(t, outra, filhos)
  }
  if (tabela === 'importacao') apagarOnde('lancamento', 'importacao_id')
  if (tabela === 'lancamento') apagarOnde('pagamento_fatura', 'lancamento_id')
  if (tabela === 'fatura') {
    apagarOnde('compra_cartao', 'fatura_id')
    apagarOnde('pagamento_fatura', 'fatura_id')
  }
  t[tabela] = t[tabela].filter((r) => !ids.has(r.id))
}

function inserir(t: Tabelas, tabela: string, dados: Linha): Linha {
  const linha = { ...PADRAO[tabela], id: novoId(), criado_em: new Date().toISOString(), ...dados }
  validar(t, tabela, linha)
  t[tabela].push(linha)
  return linha
}

type Opcoes = {
  /** Pergunta antes de apagar tudo; sem confirmação, nada é apagado. */
  confirmarApagar?: () => boolean
  aoApagar?: () => void
  /** Conteúdo para começar (só usado nos testes). */
  inicial?: () => Tabelas
}

export function criarBancoDemo(armazenamento: Armazenamento, opcoes: Opcoes = {}) {
  const { confirmarApagar = () => true, aoApagar = () => {}, inicial = tabelasVazias } = opcoes

  // Lê sempre do armazenamento: com duas abas abertas, uma não apaga o que a outra salvou.
  const ler = (): Tabelas => {
    const guardado = armazenamento.getItem(CHAVE)
    return guardado ? (JSON.parse(guardado) as Tabelas) : inicial()
  }

  /** Aplica uma mudança inteira ou nada (como uma transação). */
  function transacao<T>(acao: (t: Tabelas) => T): T {
    const copia = ler()
    const resultado = acao(copia)
    armazenamento.setItem(CHAVE, JSON.stringify(copia))
    return resultado
  }

  class Consulta implements PromiseLike<Resposta> {
    private tabela: string
    private operacao: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
    private carga: Linha[] = []
    private filtros: ((r: Linha) => boolean)[] = []
    private ordem: string | null = null
    private faixa: [number, number] | null = null
    private colunas = '*'
    private unica = false
    private conflito: string[] = []

    constructor(tabela: string) {
      this.tabela = tabela
    }
    select(colunas = '*') {
      this.colunas = colunas
      return this
    }
    insert(dados: Linha | Linha[]) {
      this.operacao = 'insert'
      this.carga = [dados].flat()
      return this
    }
    update(dados: Linha) {
      this.operacao = 'update'
      this.carga = [dados]
      return this
    }
    upsert(dados: Linha | Linha[], opcoes: { onConflict?: string } = {}) {
      this.operacao = 'upsert'
      this.carga = [dados].flat()
      this.conflito = (opcoes.onConflict ?? 'id').split(',').filter((c) => c !== 'user_id')
      return this
    }
    delete() {
      this.operacao = 'delete'
      return this
    }
    eq(coluna: string, valor: unknown) {
      this.filtros.push((r) => r[coluna] === valor)
      return this
    }
    is(coluna: string, valor: null) {
      this.filtros.push((r) => (r[coluna] ?? null) === valor)
      return this
    }
    order(coluna: string) {
      this.ordem = coluna
      return this
    }
    range(de: number, ate: number) {
      this.faixa = [de, ate]
      return this
    }
    single() {
      this.unica = true
      return this
    }

    private executar(): Linha[] {
      const passa = (r: Linha) => this.filtros.every((f) => f(r))
      if (this.operacao === 'select') {
        let linhas = ler()[this.tabela].filter(passa)
        const ordem = this.ordem
        if (ordem) linhas = [...linhas].sort((a, b) => String(a[ordem]).localeCompare(String(b[ordem]), 'pt-BR'))
        if (this.faixa) linhas = linhas.slice(this.faixa[0], this.faixa[1] + 1)
        return linhas
      }
      return transacao((t) => {
        if (this.operacao === 'insert') return this.carga.map((d) => inserir(t, this.tabela, d))
        if (this.operacao === 'upsert')
          return this.carga.map((d) => {
            const existente = t[this.tabela].find((r) => this.conflito.every((c) => r[c] === d[c]))
            if (!existente) return inserir(t, this.tabela, d)
            Object.assign(existente, d)
            validar(t, this.tabela, existente)
            return existente
          })
        const alvo = t[this.tabela].filter(passa)
        if (this.operacao === 'delete') {
          excluir(t, this.tabela, new Set(alvo.map((r) => r.id)))
          return alvo
        }
        for (const linha of alvo) {
          Object.assign(linha, this.carga[0])
          validar(t, this.tabela, linha)
        }
        return alvo
      })
    }

    then<A = Resposta, B = never>(ok?: ((v: Resposta) => A | PromiseLike<A>) | null, erro?: ((e: unknown) => B | PromiseLike<B>) | null) {
      let resposta: Resposta
      try {
        const colunas = this.colunas === '*' ? null : this.colunas.split(',').map((c) => c.trim())
        const linhas = this.executar().map((r) => (colunas ? Object.fromEntries(colunas.map((c) => [c, r[c]])) : { ...r }))
        resposta = { data: this.unica ? (linhas[0] ?? null) : linhas, error: null }
      } catch (e) {
        resposta = { data: null, error: e as ErroDemo }
      }
      return Promise.resolve(resposta).then(ok, erro)
    }
  }

  return {
    from: (tabela: string) => new Consulta(tabela),

    async rpc(nome: string, args: { p_importacao: Linha; p_lancamentos: Linha[] }): Promise<Resposta> {
      if (nome !== 'confirmar_importacao') return { data: null, error: { message: `função desconhecida: ${nome}` } }
      try {
        const id = transacao((t) => {
          const importacao = inserir(t, 'importacao', args.p_importacao)
          for (const { fatura_id, ...dados } of args.p_lancamentos) {
            const l = inserir(t, 'lancamento', { ...dados, importacao_id: importacao.id, origem: 'pdf' })
            if (fatura_id)
              inserir(t, 'pagamento_fatura', { lancamento_id: l.id, fatura_id, valor_centavos: -Number(l.valor_centavos) })
          }
          return importacao.id
        })
        return { data: id, error: null }
      } catch (e) {
        return { data: null, error: e as ErroDemo }
      }
    },

    // Sem senha: quem abre o site já está "dentro". "Sair" apaga os dados deste navegador (com confirmação).
    auth: {
      onAuthStateChange(aoMudar: (evento: string, sessao: object | null) => void) {
        queueMicrotask(() => aoMudar('INITIAL_SESSION', {}))
        return { data: { subscription: { unsubscribe() {} } } }
      },
      async signOut() {
        if (!confirmarApagar()) return { error: null }
        armazenamento.removeItem(CHAVE)
        armazenamento.removeItem(CHAVE_EXEMPLO)
        aoApagar()
        return { error: null }
      },
      async signInWithPassword() {
        return { data: null, error: null as ErroDemo | null }
      },
    },
  }
}
