import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDados } from '../dados/DadosProvider'
import { confirmarImportacao, criarCategoriaInvestimento, excluirImportacao, salvarRegras } from '../dados/repositorio'
import { estadoDaFatura } from '../dominio/calculos'
import { nomeDaFatura } from '../dominio/cartoes'
import { chaveDaDescricao, sugerirFatura } from '../dominio/classificacao'
import { formatarData, formatarReais, hojeLocal, lerReais, mesDe, reaisParaCampo } from '../dominio/dinheiro'
import { FORMAS, TIPOS } from '../dominio/rotulos'
import type { Dados, Fatura, Importacao, TipoLancamento } from '../dominio/tipos'
import { diferencaConciliacao, interpretarExtrato, temValor } from '../importacao/generico'
import { divergenciasDiarias, ehExtratoItau, interpretarItau, type BlocoDiario } from '../importacao/itau'
import { DEMO } from '../demo/modo'
import { extrairTexto, hashDoArquivo, PdfInvalido, SenhaNecessaria } from '../importacao/leitor'
import { montarLinhas, pareceEscaneado, removerRepetidas } from '../importacao/linhas'
import {
  ajustarTipo,
  aplicarAsIguais,
  aplicarSugestoes,
  classificacaoMudou,
  importacoesSobrepostas,
  linhasIniciais,
  manuaisNoPeriodo,
  marcarDuplicatas,
  tiposPermitidos,
  problemaDaLinha,
  validarRevisao,
  type LinhaRevisao,
} from '../importacao/revisao'
import { mensagemDeErro } from '../lib/erros'

type Arquivo = { nome: string; bytes: ArrayBuffer; hash: string }

type Revisao = {
  arquivo: Arquivo
  linhas: LinhaRevisao[]
  periodoInicio: string
  periodoFim: string
  saldoInicialCentavos: number | null
  saldoFinalCentavos: number | null
  /** Leitor usado: o do Itaú confere o saldo dia a dia. */
  banco: 'itau' | 'generico'
  blocos: BlocoDiario[]
}

type Estado =
  | { etapa: 'inicio'; aviso?: string }
  | { etapa: 'lendo' }
  | { etapa: 'senha'; arquivo: Arquivo; incorreta: boolean }
  | { etapa: 'escaneado'; nome: string }
  | { etapa: 'ja_importado'; importacao: Importacao; quantidade: number }
  | { etapa: 'revisao'; revisao: Revisao }
  | { etapa: 'concluido'; quantidade: number; mes: string }

export function Importar() {
  const { dados } = useDados()
  const [estado, setEstado] = useState<Estado>({ etapa: 'inicio' })
  const entrada = useRef<HTMLInputElement>(null)

  async function ler(arquivo: Arquivo, senha?: string) {
    if (!dados) return
    setEstado({ etapa: 'lendo' })
    const existente = dados.importacoes.find((i) => i.hashArquivo === arquivo.hash)
    if (existente) {
      const quantidade = dados.lancamentos.filter((l) => l.importacaoId === existente.id).length
      return setEstado({ etapa: 'ja_importado', importacao: existente, quantidade })
    }
    try {
      const { itens, paginas } = await extrairTexto(arquivo.bytes, senha)
      if (pareceEscaneado(itens, paginas)) return setEstado({ etapa: 'escaneado', nome: arquivo.nome })
      const linhasPdf = montarLinhas(itens)
      const itau = ehExtratoItau(linhasPdf)
      const doItau = itau ? interpretarItau(linhasPdf) : null
      const extrato = doItau ?? interpretarExtrato(removerRepetidas(linhasPdf, temValor), hojeLocal())
      setEstado({
        etapa: 'revisao',
        revisao: {
          arquivo,
          banco: itau ? 'itau' : 'generico',
          blocos: doItau?.blocos ?? [],
          linhas: aplicarSugestoes(marcarDuplicatas(linhasIniciais(extrato.movimentos), dados.lancamentos), dados, hojeLocal()),
          periodoInicio: extrato.periodoInicio ?? '',
          periodoFim: extrato.periodoFim ?? '',
          saldoInicialCentavos: extrato.saldoInicialCentavos,
          saldoFinalCentavos: extrato.saldoFinalCentavos,
        },
      })
    } catch (e) {
      if (e instanceof SenhaNecessaria) return setEstado({ etapa: 'senha', arquivo, incorreta: e.incorreta })
      setEstado({ etapa: 'inicio', aviso: e instanceof PdfInvalido ? e.message : mensagemDeErro(e) })
    }
  }

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return
    const bytes = await arquivo.arrayBuffer()
    await ler({ nome: arquivo.name, bytes, hash: await hashDoArquivo(bytes) })
    if (entrada.current) entrada.current.value = ''
  }

  const recomecar = () => setEstado({ etapa: 'inicio' })

  return (
    <section>
      <h1>Importar extrato</h1>

      {estado.etapa === 'inicio' && (
        <>
          <div className="caixa-importar">
            <p>Escolha o PDF do extrato da conta corrente.</p>
            <label className="botao-arquivo">
              Escolher PDF
              <input ref={entrada} type="file" accept="application/pdf,.pdf" onChange={(e) => void escolher(e.target.files?.[0])} />
            </label>
            <p className="ajuda">
              O arquivo é lido neste aparelho e não é enviado para lugar nenhum. Só os lançamentos que você confirmar são salvos, junto
              com o período, os saldos e uma impressão digital do arquivo (para reconhecer se ele for importado de novo).
            </p>
            {DEMO && (
              <p className="ajuda">
                Sem extrato à mão?{' '}
                <a href="/extrato-demo.pdf" download>
                  Baixe um extrato fictício
                </a>{' '}
                e envie-o aqui para testar a importação.
              </p>
            )}
          </div>
          {estado.aviso && (
            <p className="erro" role="alert">
              {estado.aviso}
            </p>
          )}
          {dados && <Historico dados={dados} />}
        </>
      )}

      {estado.etapa === 'lendo' && <p className="sutil">Lendo o PDF…</p>}

      {estado.etapa === 'senha' && <PedirSenha estado={estado} aoEnviar={(s) => void ler(estado.arquivo, s)} aoCancelar={recomecar} />}

      {estado.etapa === 'escaneado' && (
        <div className="aviso" role="alert">
          <strong>Este PDF parece ser uma imagem escaneada</strong>
          <p className="ajuda">
            Não há texto para ler em "{estado.nome}". Exporte o extrato novamente pelo app ou pelo internet banking do banco, em PDF.
          </p>
          <button type="button" className="secundario" onClick={recomecar}>
            Escolher outro arquivo
          </button>
        </div>
      )}

      {estado.etapa === 'ja_importado' && (
        <div className="aviso" role="note">
          <strong>Este arquivo já foi importado</strong>
          <p className="ajuda">
            Importado em {formatarData(estado.importacao.criadoEm!.slice(0, 10))}, cobrindo {formatarData(estado.importacao.periodoInicio)} a{' '}
            {formatarData(estado.importacao.periodoFim)}, com {estado.quantidade} {estado.quantidade === 1 ? 'lançamento' : 'lançamentos'}.
            Nada foi salvo de novo, então os totais não mudaram.
          </p>
          <button type="button" className="secundario" onClick={recomecar}>
            Escolher outro arquivo
          </button>
        </div>
      )}

      {estado.etapa === 'revisao' && dados && (
        <TelaRevisao
          dados={dados}
          inicial={estado.revisao}
          aoCancelar={recomecar}
          aoConcluir={(quantidade, mes) => setEstado({ etapa: 'concluido', quantidade, mes })}
        />
      )}

      {estado.etapa === 'concluido' && (
        <div className="caixa-importar">
          <p>
            <strong>
              {estado.quantidade} {estado.quantidade === 1 ? 'lançamento salvo' : 'lançamentos salvos'}.
            </strong>
          </p>
          <div className="acoes">
            <Link className="botao" to={`/?mes=${estado.mes}`}>
              Ver a visão geral
            </Link>
            <button type="button" className="secundario" onClick={recomecar}>
              Importar outro
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function PedirSenha({ estado, aoEnviar, aoCancelar }: { estado: { arquivo: Arquivo; incorreta: boolean }; aoEnviar: (s: string) => void; aoCancelar: () => void }) {
  const [senha, setSenha] = useState('')
  return (
    <form
      className="caixa-importar formulario-simples"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        aoEnviar(senha)
      }}
    >
      <p>
        <strong>"{estado.arquivo.nome}" tem senha.</strong> Ela é usada só neste aparelho para abrir o arquivo e não é guardada.
      </p>
      <label>
        Senha do PDF
        <input type="password" autoComplete="off" autoFocus required value={senha} onChange={(e) => setSenha(e.target.value)} />
      </label>
      {estado.incorreta && (
        <p className="erro" role="alert">
          Senha incorreta.
        </p>
      )}
      <div className="acoes">
        <button type="submit">Abrir</button>
        <button type="button" className="secundario" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

function TelaRevisao(props: { dados: Dados; inicial: Revisao; aoCancelar: () => void; aoConcluir: (quantidade: number, mes: string) => void }) {
  const { dados, inicial, aoCancelar, aoConcluir } = props
  const { recarregar } = useDados()
  const [linhas, setLinhas] = useState(inicial.linhas)
  const [inicio, setInicio] = useState(inicial.periodoInicio)
  const [fim, setFim] = useState(inicial.periodoFim)
  const [filtro, setFiltro] = useState<'todos' | 'conferir' | 'repetidos'>('todos')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const hoje = hojeLocal()
  const faturasAbertas = dados.faturas
    .map((f) => ({ f, saldo: estadoDaFatura(f, dados, hoje).saldoAPagarCentavos }))
    .filter((x) => x.saldo > 0)
    .sort((a, b) => b.f.mesReferencia.localeCompare(a.f.mesReferencia))

  const mudar = (ordem: number, alteracao: Partial<LinhaRevisao>) =>
    setLinhas((ls) => {
      let novas = ls.map((l) => (l.ordem === ordem ? ajustarTipo({ ...l, ...alteracao }) : l))
      const linha = novas.find((l) => l.ordem === ordem)!
      // Virou pagamento de fatura: sugere a fatura em aberto de valor compatível.
      if (alteracao.tipo === 'pagamento_fatura' && !linha.faturaId) {
        const reservado = new Map<string, number>()
        for (const o of novas) if (o.incluir && o.faturaId && o.ordem !== ordem) reservado.set(o.faturaId, (reservado.get(o.faturaId) ?? 0) - o.valorCentavos)
        const f = sugerirFatura(dados, -linha.valorCentavos, linha.data, hoje, reservado)
        if (f) novas = novas.map((l) => (l.ordem === ordem ? { ...l, faturaId: f.id } : l))
      }
      // "Aplicar a futuros" também vale para as linhas iguais desta revisão.
      if (linha.aplicarFuturos && (alteracao.aplicarFuturos || alteracao.tipo || 'categoriaId' in alteracao || 'investimentoId' in alteracao)) {
        novas = aplicarAsIguais(novas, ordem)
      }
      return novas
    })

  const incertas = linhas.filter((l) => l.confianca === 'incerta').length
  const incluidas = linhas.filter((l) => l.incluir)
  const entradas = incluidas.filter((l) => l.valorCentavos > 0).reduce((a, l) => a + l.valorCentavos, 0)
  const saidas = incluidas.filter((l) => l.valorCentavos < 0).reduce((a, l) => a - l.valorCentavos, 0)
  const diferenca = diferencaConciliacao(inicial, linhas.map((l) => l.valorCentavos))
  const sobrepostas = inicio && fim ? importacoesSobrepostas(dados, inicio, fim) : []
  const manuais = inicio && fim ? manuaisNoPeriodo(dados, inicio, fim) : []
  const repetidos = linhas.filter((l) => l.duplicata).length
  const visiveis = linhas.filter((l) => (filtro === 'conferir' ? l.confianca === 'incerta' : filtro === 'repetidos' ? l.duplicata : true))
  const divergencias = divergenciasDiarias(inicial.blocos, new Map(linhas.map((l) => [l.ordem, l.valorCentavos])))
  const diasConferidos = inicial.blocos.filter((b) => b.saldoAnteriorCentavos !== null).length

  async function confirmar() {
    setErro('')
    const v = validarRevisao(linhas, inicio, fim)
    if (!v.ok) {
      setErro(v.erro)
      // Leva até a linha com problema.
      if (v.ordem !== undefined) {
        setFiltro('todos')
        setTimeout(() => document.getElementById(`linha-revisao-${v.ordem}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
      }
      return
    }
    setSalvando(true)
    try {
      await salvarRegras(v.regras)
      await confirmarImportacao(
        {
          hashArquivo: inicial.arquivo.hash,
          nomeArquivo: inicial.arquivo.nome,
          periodoInicio: inicio,
          periodoFim: fim,
          saldoInicialCentavos: inicial.saldoInicialCentavos,
          saldoFinalCentavos: inicial.saldoFinalCentavos,
        },
        v.lancamentos,
      )
      await recarregar()
      aoConcluir(v.lancamentos.length, mesDe(fim))
    } catch (e) {
      setErro(mensagemDeErro(e))
      setSalvando(false)
    }
  }

  return (
    <div className="revisao">
      <p className="sutil">{inicial.arquivo.nome}</p>

      <div className="campos-lado periodo">
        <label>
          Início do período
          <input type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </label>
        <label>
          Fim do período
          <input type="date" required value={fim} onChange={(e) => setFim(e.target.value)} />
        </label>
      </div>

      <Conciliacao inicial={inicial.saldoInicialCentavos} final={inicial.saldoFinalCentavos} diferenca={diferenca} soma={linhas.reduce((a, l) => a + l.valorCentavos, 0)} />
      {diasConferidos > 0 &&
        (divergencias.length === 0 ? (
          <p className="conciliacao ok">Saldo conferido dia a dia: {diasConferidos} {diasConferidos === 1 ? 'dia' : 'dias'}, todos batem ✓</p>
        ) : (
          <div className="conciliacao divergente" role="status">
            Saldo do dia não bate em {divergencias.length} de {diasConferidos} dias:
            <ul>
              {divergencias.map((d) => (
                <li key={d.data}>
                  {formatarData(d.data)}: diferença de {formatarReais(Math.abs(d.diferencaCentavos))}
                </li>
              ))}
            </ul>
            Os lançamentos desses dias estão em "Para conferir".
          </div>
        ))}

      {(sobrepostas.length > 0 || manuais.length > 0) && (
        <div className="aviso" role="note">
          <strong>Parte deste período já está no app</strong>
          <ul>
            {sobrepostas.map((s) => (
              <li key={s.id}>
                Extrato importado de {formatarData(s.periodoInicio)} a {formatarData(s.periodoFim)}
              </li>
            ))}
            {manuais.length > 0 && (
              <li>
                {manuais.length} {manuais.length === 1 ? 'lançamento digitado' : 'lançamentos digitados'} à mão:{' '}
                {manuais.map((l) => `${l.descricaoOriginal} (${formatarReais(Math.abs(l.valorCentavos))})`).join(', ')}
              </li>
            )}
          </ul>
          <p className="ajuda">
            {repetidos > 0
              ? `${repetidos} ${repetidos === 1 ? 'lançamento igual a um que já está no app foi desmarcado' : 'lançamentos iguais a outros que já estão no app foram desmarcados'} (veja "Possíveis repetidos"). Confira também os digitados à mão, que podem ter outra descrição.`
              : 'Nenhum lançamento idêntico encontrado. Confira os digitados à mão, que podem ter outra descrição.'}
          </p>
        </div>
      )}

      <div className="resumo-revisao">
        <span>
          <strong>{incluidas.length}</strong> de {linhas.length} lançamentos
        </span>
        <span>Entradas {formatarReais(entradas)}</span>
        <span>Saídas {formatarReais(saidas)}</span>
      </div>

      {(incertas > 0 || repetidos > 0) && (
        <div className="filtros" role="group" aria-label="Filtro">
          {(
            [
              ['todos', `Todos (${linhas.length})`],
              ...(incertas ? [['conferir', `Para conferir (${incertas})`]] : []),
              ...(repetidos ? [['repetidos', `Possíveis repetidos (${repetidos})`]] : []),
            ] as [typeof filtro, string][]
          ).map(([f, rotulo]) => (
            <button key={f} type="button" className={filtro === f ? '' : 'secundario'} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
              {rotulo}
            </button>
          ))}
        </div>
      )}

      {linhas.length === 0 ? (
        <p className="vazio">
          Nenhuma movimentação reconhecida neste PDF. Hoje o app conhece o extrato de conta corrente do Itaú; outros formatos usam um leitor genérico.
        </p>
      ) : (
        <ul className="lista lista-revisao">
          {visiveis.map((l) => (
            <ItemRevisao key={l.ordem} linha={l} dados={dados} faturas={faturasAbertas} mudar={(a) => mudar(l.ordem, a)} />
          ))}
        </ul>
      )}

      <div className="acoes barra-confirmar">
        {erro && (
          <p className="erro erro-barra" role="alert">
            <strong>Não foi possível salvar.</strong> {erro}
          </p>
        )}
        <button type="button" disabled={salvando} onClick={() => void confirmar()}>
          {salvando ? 'Salvando…' : `Confirmar ${incluidas.length} ${incluidas.length === 1 ? 'lançamento' : 'lançamentos'}`}
        </button>
        <button type="button" className="secundario" disabled={salvando} onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

function Conciliacao({ inicial, final, diferenca, soma }: { inicial: number | null; final: number | null; diferenca: number | null; soma: number }) {
  if (diferenca === null)
    return (
      <p className="conciliacao">
        O extrato não trouxe saldo inicial e final reconhecíveis, então não dá para conferir se todas as linhas foram lidas.
      </p>
    )
  return (
    <p className={diferenca === 0 ? 'conciliacao ok' : 'conciliacao divergente'} role="status">
      Saldo inicial {formatarReais(inicial!)} {soma < 0 ? '−' : '+'} movimentos {formatarReais(Math.abs(soma))} ={' '}
      {formatarReais(inicial! + soma)}
      {diferenca === 0 ? ' ✓ bate com o saldo final' : ` · saldo final é ${formatarReais(final!)}: diferença de ${formatarReais(Math.abs(diferenca))}`}
    </p>
  )
}

const NOVO_INVESTIMENTO = '__novo__'

/** Cria uma categoria de investimento sem sair da revisão (a revisão continua como está). */
function NovoInvestimento({ aoCriar, aoCancelar }: { aoCriar: (id: string) => void; aoCancelar: () => void }) {
  const { recarregar } = useDados()
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function criar() {
    if (!nome.trim()) return setErro('Dê um nome ao investimento.')
    setErro('')
    setSalvando(true)
    try {
      const id = await criarCategoriaInvestimento(nome)
      await recarregar()
      aoCriar(id)
    } catch (e) {
      setErro(mensagemDeErro(e))
      setSalvando(false)
    }
  }

  return (
    <div className="novo-investimento">
      <input
        autoFocus
        maxLength={60}
        aria-label="Nome do novo investimento"
        placeholder="Ex.: Reserva de emergência, Cofrinho"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void criar()
          }
          if (e.key === 'Escape') aoCancelar()
        }}
      />
      <button type="button" className="botao-pequeno" disabled={salvando} onClick={() => void criar()}>
        {salvando ? 'Criando…' : 'Criar'}
      </button>
      <button type="button" className="secundario botao-pequeno" disabled={salvando} onClick={aoCancelar}>
        Cancelar
      </button>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

type PropsItem = { linha: LinhaRevisao; dados: Dados; faturas: { f: Fatura; saldo: number }[]; mudar: (a: Partial<LinhaRevisao>) => void }

function ItemRevisao({ linha: l, dados, faturas, mudar }: PropsItem) {
  const [valorTexto, setValorTexto] = useState(l.valorCentavos ? reaisParaCampo(l.valorCentavos) : '')
  const [saida, setSaida] = useState(l.valorCentavos <= 0)
  const categorias = dados.categorias.filter((c) => !c.arquivadaEm)
  const investimentos = dados.categoriasInvestimento.filter((c) => !c.arquivadaEm)
  const incerta = l.confianca === 'incerta'
  // Destaque em vermelho enquanto a linha impedir o salvamento; some sozinho quando for corrigida.
  const problema = problemaDaLinha(l)
  const [criandoInvestimento, setCriandoInvestimento] = useState(false)

  const aplicarValor = (texto: string, ehSaida: boolean) => {
    const c = lerReais(texto) ?? 0
    mudar({ valorCentavos: ehSaida ? -c : c })
  }

  return (
    <li id={`linha-revisao-${l.ordem}`} className={`item-revisao${incerta ? ' incerta' : ''}${l.incluir ? '' : ' excluida'}${problema ? ' com-erro' : ''}`}
      aria-invalid={problema ? true : undefined}
    >
      <label className="incluir">
        <input type="checkbox" checked={l.incluir} onChange={(e) => mudar({ incluir: e.target.checked })} aria-label={`Incluir ${l.descricao}`} />
      </label>
      <div className="item-corpo">
        <div className="item-linha">
          <span className="item-titulo" title={l.descricao}>
            {l.descricao}
          </span>
          <span className="valor">
            {l.valorCentavos === 0 ? 'sem valor' : l.valorCentavos > 0 ? `+${formatarReais(l.valorCentavos)}` : formatarReais(-l.valorCentavos)}
          </span>
        </div>
        {problema && (
          <p className="motivo-erro" role="status">
            {problema}
          </p>
        )}
        <span className="item-sub">
          {formatarData(l.data)}
          {l.formaPagamento !== 'outro' && ` · ${FORMAS[l.formaPagamento]}`}
          {l.duplicata && <span className="selo selo-parcial">Possível repetido: já está no app</span>}
          {incerta && <span className="selo selo-vencida">Conferir: {l.motivo}</span>}
          {l.sugestao && !classificacaoMudou(l) && <span className="selo">Sugerido: {l.sugestao.explicacao}</span>}
        </span>

        {incerta && (
          <div className="campos-correcao">
            <input type="date" aria-label="Data" value={l.data} onChange={(e) => mudar({ data: e.target.value })} />
            <input
              inputMode="decimal"
              aria-label="Valor"
              placeholder="0,00"
              value={valorTexto}
              onChange={(e) => {
                setValorTexto(e.target.value)
                aplicarValor(e.target.value, saida)
              }}
            />
            <select
              aria-label="Sentido"
              value={saida ? 'saida' : 'entrada'}
              onChange={(e) => {
                setSaida(e.target.value === 'saida')
                aplicarValor(valorTexto, e.target.value === 'saida')
              }}
            >
              <option value="saida">Saída</option>
              <option value="entrada">Entrada</option>
            </select>
          </div>
        )}

        {l.incluir && (
          <div className="campos-classificacao">
            <select aria-label="Tipo" value={l.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoLancamento })}>
              {tiposPermitidos(l.valorCentavos || -1).map((t) => (
                <option key={t} value={t}>
                  {TIPOS[t].rotulo}
                </option>
              ))}
            </select>
            {(l.tipo === 'despesa' || l.tipo === 'estorno') && (
              <select aria-label="Categoria" value={l.categoriaId} onChange={(e) => mudar({ categoriaId: e.target.value })}>
                <option value="">A classificar</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            )}
            {(l.tipo === 'aporte' || l.tipo === 'retirada') && (
              <select
                aria-label="Investimento"
                value={criandoInvestimento ? NOVO_INVESTIMENTO : l.investimentoId}
                onChange={(e) => (e.target.value === NOVO_INVESTIMENTO ? setCriandoInvestimento(true) : mudar({ investimentoId: e.target.value }))}
              >
                <option value="" disabled>
                  {investimentos.length ? 'Escolha o investimento…' : 'Nenhum investimento ainda'}
                </option>
                {investimentos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
                <option value={NOVO_INVESTIMENTO}>+ Criar novo investimento…</option>
              </select>
            )}
            {(l.tipo === 'aporte' || l.tipo === 'retirada') && criandoInvestimento && (
              <NovoInvestimento
                aoCriar={(id) => {
                  mudar({ investimentoId: id })
                  setCriandoInvestimento(false)
                }}
                aoCancelar={() => setCriandoInvestimento(false)}
              />
            )}
            {l.tipo === 'pagamento_fatura' && (
              <select aria-label="Fatura paga" value={l.faturaId} onChange={(e) => mudar({ faturaId: e.target.value })}>
                <option value="">Sem fatura (fica como pendência)</option>
                {faturas
                  .filter((x) => x.f.id !== l.faturaId)
                  .concat(l.faturaId ? dados.faturas.filter((f) => f.id === l.faturaId).map((f) => ({ f, saldo: estadoDaFatura(f, dados, hojeLocal()).saldoAPagarCentavos })) : [])
                  .map(({ f, saldo }) => (
                    <option key={f.id} value={f.id}>
                      {nomeDaFatura(dados, f)} · falta {formatarReais(saldo)}
                    </option>
                  ))}
              </select>
            )}
          </div>
        )}
        {l.incluir && (classificacaoMudou(l) || l.aplicarFuturos) && chaveDaDescricao(l.descricao) && (
          <label className="opcao aplicar-futuros">
            <input type="checkbox" checked={l.aplicarFuturos} onChange={(e) => mudar({ aplicarFuturos: e.target.checked })} />
            Aplicar a futuros lançamentos de “{chaveDaDescricao(l.descricao)}”
          </label>
        )}
      </div>
    </li>
  )
}

function Historico({ dados }: { dados: Dados }) {
  const { recarregar } = useDados()
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const importacoes = [...dados.importacoes].sort((a, b) => b.periodoFim.localeCompare(a.periodoFim))
  if (importacoes.length === 0) return null

  async function desfazer(id: string) {
    setErro('')
    try {
      await excluirImportacao(id)
      setConfirmando(null)
      await recarregar()
    } catch (e) {
      setErro(mensagemDeErro(e))
    }
  }

  return (
    <div className="espaco-acima">
      <h2 className="titulo-secao">Extratos importados</h2>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <ul className="lista">
        {importacoes.map((i) => {
          const qtd = dados.lancamentos.filter((l) => l.importacaoId === i.id).length
          return (
            <li key={i.id} className="linha-item">
              <span className="item-texto">
                <span className="item-titulo">{i.nomeArquivo}</span>
                <span className="item-sub">
                  {formatarData(i.periodoInicio)} a {formatarData(i.periodoFim)} · {qtd} {qtd === 1 ? 'lançamento' : 'lançamentos'}
                </span>
              </span>
              {confirmando === i.id ? (
                <span className="lado-direito">
                  <button type="button" className="perigo" onClick={() => void desfazer(i.id)}>
                    Apagar {qtd}
                  </button>
                  <button type="button" className="link" onClick={() => setConfirmando(null)}>
                    Manter
                  </button>
                </span>
              ) : (
                <button type="button" className="link" onClick={() => setConfirmando(i.id)}>
                  Desfazer
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {confirmando && (
        <p className="ajuda">Desfazer apaga todos os lançamentos que vieram deste extrato, inclusive as categorias que você ajustou neles.</p>
      )}
    </div>
  )
}
