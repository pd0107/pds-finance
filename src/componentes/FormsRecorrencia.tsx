import { useState, type FormEvent } from 'react'
import { Painel } from './Painel'
import { RodapeFormulario, useEnvio } from './Envio'
import { useDados } from '../dados/DadosProvider'
import { atualizarRecorrencia, criarRecorrencia, excluirRecorrencia, vincularRecorrencia } from '../dados/repositorio'
import { formatarData, formatarReais, lerReais, nomeDoMes, reaisParaCampo } from '../dominio/dinheiro'
import { candidatosParaVincular } from '../dominio/recorrencias'
import type { Mes, Recorrencia } from '../dominio/tipos'

export function FormRecorrencia({ recorrencia, aoFechar }: { recorrencia?: Recorrencia; aoFechar: () => void }) {
  const { dados } = useDados()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const [nome, setNome] = useState(recorrencia?.nome ?? '')
  const [valor, setValor] = useState(recorrencia ? reaisParaCampo(recorrencia.valorEsperadoCentavos) : '')
  const [dia, setDia] = useState(recorrencia?.diaPrevisto.toString() ?? '')
  const [meio, setMeio] = useState<Recorrencia['meio']>(recorrencia?.meio ?? 'conta')
  const [cartaoId, setCartaoId] = useState(recorrencia?.cartaoId ?? '')
  const [categoriaId, setCategoriaId] = useState(recorrencia?.categoriaId ?? '')
  const [ativa, setAtiva] = useState(recorrencia?.ativa ?? true)
  const cartoes = (dados?.cartoes ?? []).filter((c) => !c.arquivadoEm || c.id === cartaoId)
  const categorias = (dados?.categorias ?? []).filter((c) => !c.arquivadaEm || c.id === categoriaId)

  function salvar(e: FormEvent) {
    e.preventDefault()
    if (!nome.trim()) return setErro('Dê um nome, por exemplo "Academia".')
    const centavos = lerReais(valor)
    if (!centavos) return setErro('Informe o valor esperado, por exemplo 120,00.')
    const d = Number(dia)
    if (!Number.isInteger(d) || d < 1 || d > 31) return setErro('O dia vai de 1 a 31.')
    if (meio === 'cartao' && !cartaoId) return setErro('Escolha o cartão.')
    const registro = { nome, valorEsperadoCentavos: centavos, diaPrevisto: d, meio, cartaoId: cartaoId || null, categoriaId: categoriaId || null, ativa }
    void executar(() => (recorrencia ? atualizarRecorrencia(recorrencia.id, registro) : criarRecorrencia(registro)))
  }

  return (
    <Painel titulo={recorrencia ? 'Editar recorrência' : 'Nova recorrência'} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <label>
          Nome
          <input required maxLength={60} placeholder="Ex.: Academia" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <div className="campos-lado">
          <label>
            Valor esperado (R$)
            <input inputMode="decimal" required placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
          </label>
          <label>
            Dia do mês
            <input inputMode="numeric" required maxLength={2} placeholder="5" value={dia} onChange={(e) => setDia(e.target.value)} />
          </label>
        </div>
        <fieldset className="opcoes">
          <legend>Onde aparece</legend>
          <label className="opcao">
            <input type="radio" name="meio" checked={meio === 'conta'} onChange={() => setMeio('conta')} /> Na conta (Pix, débito, boleto)
          </label>
          <label className="opcao">
            <input type="radio" name="meio" checked={meio === 'cartao'} onChange={() => setMeio('cartao')} /> Na fatura do cartão
          </label>
        </fieldset>
        {meio === 'cartao' && (
          <label>
            Cartão
            <select value={cartaoId} onChange={(e) => setCartaoId(e.target.value)}>
              <option value="" disabled>
                Escolha…
              </option>
              {cartoes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.apelido}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Categoria
          <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
            <option value="">A classificar</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <span className="ajuda">Ao vincular, o lançamento sem categoria recebe esta.</span>
        </label>
        {recorrencia && (
          <label className="opcao">
            <input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Ativa (desmarque quando cancelar a conta)
          </label>
        )}
        <span className="ajuda">Enquanto não houver lançamento vinculado no mês, ela aparece como "Prevista" e não soma em nada.</span>
        <RodapeFormulario
          erro={erro}
          salvando={salvando}
          excluir={recorrencia ? () => void executar(() => excluirRecorrencia(recorrencia.id)) : undefined}
          avisoExclusao="Os lançamentos vinculados continuam; só deixam de aparecer como recorrentes."
        />
      </form>
    </Painel>
  )
}

/** Escolher qual lançamento do mês é esta recorrência. */
export function FormVincularRecorrencia({ recorrencia, mes, aoFechar }: { recorrencia: Recorrencia; mes: Mes; aoFechar: () => void }) {
  const { dados } = useDados()
  const { erro, setErro, salvando, executar } = useEnvio(aoFechar)
  const candidatos = dados ? candidatosParaVincular(dados, recorrencia, mes) : []
  const [escolhido, setEscolhido] = useState(candidatos[0] ? `${candidatos[0].tipo}:${candidatos[0].id}` : '')

  function salvar(e: FormEvent) {
    e.preventDefault()
    const c = candidatos.find((x) => `${x.tipo}:${x.id}` === escolhido)
    if (!c) return setErro('Escolha um lançamento.')
    void executar(() => vincularRecorrencia({ tipo: c.tipo, id: c.id }, recorrencia.id, recorrencia.categoriaId))
  }

  return (
    <Painel titulo={`Vincular ${recorrencia.nome}`} aoFechar={aoFechar}>
      <form className="formulario" onSubmit={salvar}>
        <p className="ajuda">
          Esperado: {formatarReais(recorrencia.valorEsperadoCentavos)} por volta do dia {recorrencia.diaPrevisto}. Escolha o lançamento de{' '}
          {nomeDoMes(mes)} que é esta conta. Os mais parecidos aparecem primeiro.
        </p>
        {candidatos.length === 0 ? (
          <p className="vazio">
            Nenhum {recorrencia.meio === 'cartao' ? 'item nas faturas' : 'gasto na conta'} de {nomeDoMes(mes)} disponível. Importe o extrato ou lance
            o gasto e volte aqui.
          </p>
        ) : (
          <fieldset className="opcoes lista-escolha">
            <legend>Lançamentos de {nomeDoMes(mes)}</legend>
            {candidatos.slice(0, 12).map((c) => (
              <label key={`${c.tipo}:${c.id}`} className="opcao opcao-pagamento">
                <input type="radio" name="candidato" checked={escolhido === `${c.tipo}:${c.id}`} onChange={() => setEscolhido(`${c.tipo}:${c.id}`)} />
                <span className="item-texto">
                  <span className="item-titulo">{c.descricao}</span>
                  <span className="item-sub">
                    {formatarData(c.data)} · {formatarReais(c.valorCentavos)} · {c.motivo}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {candidatos.length > 0 && <RodapeFormulario erro={erro} salvando={salvando} rotuloSalvar="Vincular" />}
      </form>
    </Painel>
  )
}
