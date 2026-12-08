import { useState } from 'react'
import { useDados } from '../dados/DadosProvider'
import { mensagemDeErro } from '../lib/erros'

/** Estado comum dos formulários: salvar no banco, recarregar os dados e fechar; ou mostrar o erro. */
export function useEnvio(aoFechar: () => void) {
  const { recarregar } = useDados()
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function executar(acao: () => Promise<unknown>) {
    setErro('')
    setSalvando(true)
    try {
      await acao()
      await recarregar()
      aoFechar()
    } catch (e) {
      setErro(mensagemDeErro(e))
      setSalvando(false)
    }
  }
  return { erro, setErro, salvando, executar }
}

type RodapeProps = {
  erro: string
  salvando: boolean
  rotuloSalvar?: string
  /** Quando presente, mostra "Excluir" com confirmação. */
  excluir?: () => void
  avisoExclusao?: string
}

export function RodapeFormulario({ erro, salvando, rotuloSalvar = 'Salvar', excluir, avisoExclusao }: RodapeProps) {
  const [confirmando, setConfirmando] = useState(false)
  return (
    <>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      {confirmando && avisoExclusao && <p className="ajuda">{avisoExclusao}</p>}
      <div className="acoes">
        <button type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : rotuloSalvar}
        </button>
        {excluir &&
          (confirmando ? (
            <button type="button" className="perigo" disabled={salvando} onClick={excluir}>
              Confirmar exclusão
            </button>
          ) : (
            <button type="button" className="secundario" onClick={() => setConfirmando(true)}>
              Excluir
            </button>
          ))}
      </div>
    </>
  )
}
