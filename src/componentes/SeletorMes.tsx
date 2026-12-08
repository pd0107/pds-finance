import { useSearchParams } from 'react-router-dom'
import { hojeLocal, mesDe, nomeDoMes, somarMeses } from '../dominio/dinheiro'
import type { Mes } from '../dominio/tipos'

/** Mês escolhido fica na URL (?mes=AAAA-MM): sobrevive a recarregar e ao botão voltar. */
export function useMes(): [Mes, (m: Mes) => void] {
  const [params, setParams] = useSearchParams()
  const atual = mesDe(hojeLocal())
  const mes = /^\d{4}-\d{2}$/.test(params.get('mes') ?? '') ? params.get('mes')! : atual
  const mudar = (m: Mes) => {
    const p = new URLSearchParams(params)
    if (m === atual) p.delete('mes')
    else p.set('mes', m)
    setParams(p, { replace: true })
  }
  return [mes, mudar]
}

export function SeletorMes() {
  const [mes, setMes] = useMes()
  const atual = mesDe(hojeLocal())
  return (
    <div className="seletor-mes" role="group" aria-label="Mês">
      <button type="button" className="secundario icone-botao" onClick={() => setMes(somarMeses(mes, -1))} aria-label="Mês anterior">
        ‹
      </button>
      <span className="nome-mes" aria-live="polite">
        {nomeDoMes(mes)}
      </span>
      <button type="button" className="secundario icone-botao" onClick={() => setMes(somarMeses(mes, 1))} aria-label="Próximo mês">
        ›
      </button>
      {mes !== atual && (
        <button type="button" className="link" onClick={() => setMes(atual)}>
          Mês atual
        </button>
      )}
    </div>
  )
}
