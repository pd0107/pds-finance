import { useDados } from '../dados/DadosProvider'
import { carregarExemplo, vendoExemplo } from './bancoDemo'

/** Faixa do topo na versão sem servidor: explica onde os dados ficam e oferece o exemplo. */
export function AvisoDemo({ apagar }: { apagar: () => void }) {
  const { dados } = useDados()
  const vazio = dados !== null && Object.values(dados).every((lista) => lista.length === 0)

  if (dados !== null && vendoExemplo(window.localStorage)) {
    return (
      <p className="faixa-demo">
        Você está vendo dados de exemplo, todos fictícios.
        <button type="button" className="secundario botao-pequeno" onClick={apagar}>
          Apagar e começar do zero
        </button>
      </p>
    )
  }
  return (
    <p className="faixa-demo">
      Seus dados ficam salvos só neste navegador, sem cadastro nem senha. Faça backup em Ajustes.
      {vazio && (
        <button
          type="button"
          className="secundario botao-pequeno"
          onClick={() => {
            if (carregarExemplo(window.localStorage)) window.location.reload()
          }}
        >
          Ver com dados de exemplo
        </button>
      )}
    </p>
  )
}
