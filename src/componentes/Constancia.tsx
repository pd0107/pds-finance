import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Dados, Mes } from '../dominio/tipos'
import { constanciaDeInvestimento } from '../dominio/constancia'
import { formatarReais, nomeDoMes } from '../dominio/dinheiro'

const CHAVE = 'pds-constancia-desmarcados'
const ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function Chama() {
  return (
    <svg className="constancia-chama" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3c.4 3-1.6 4.6-3.2 6.4C7.4 11 6.5 12.6 6.5 14.6a5.5 5.5 0 0 0 11 0c0-1.9-.9-3.5-2-4.7-.2 1.2-.8 2-1.7 2.4.5-3.4-.4-6.4-1.8-9.3Z" />
    </svg>
  )
}

/** Número que sobe até o valor (respeita "reduzir movimento"). */
function useContagem(alvo: number) {
  const [valor, setValor] = useState(alvo)
  const ant = useRef(alvo)
  useEffect(() => {
    const de = ant.current
    ant.current = alvo
    if (de === alvo || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValor(alvo)
      return
    }
    const inicio = performance.now()
    let quadro = 0
    const passo = (t: number) => {
      const p = Math.min((t - inicio) / 600, 1)
      setValor(Math.round(de + (alvo - de) * (1 - Math.pow(1 - p, 3))))
      if (p < 1) quadro = requestAnimationFrame(passo)
    }
    quadro = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro)
  }, [alvo])
  return valor
}

export function Constancia({ dados, mes, hoje }: { dados: Dados; mes: Mes; hoje: string }) {
  const [desmarcados, setDesmarcados] = useState<Set<Mes>>(() => {
    try {
      return new Set<Mes>(JSON.parse(localStorage.getItem(CHAVE) ?? '[]'))
    } catch {
      return new Set<Mes>()
    }
  })
  const c = constanciaDeInvestimento(dados, mes, hoje, desmarcados)
  const exibido = useContagem(c.sequencia)
  const grade = useRef<HTMLDivElement>(null)
  const anel = useRef<HTMLSpanElement>(null)
  const [escolhido, setEscolhido] = useState<Mes | null>(null)
  const doEscolhido = c.meses.find((m) => m.mes === escolhido)

  // O anel de seleção desliza até o mês tocado, como a pílula do menu.
  useLayoutEffect(() => {
    const el = anel.current
    const alvo = escolhido ? grade.current?.querySelector<HTMLElement>(`[data-mes="${escolhido}"]`) : null
    if (!el) return
    el.style.opacity = alvo ? '1' : '0'
    if (!alvo) return
    el.style.width = `${alvo.offsetWidth}px`
    el.style.height = `${alvo.offsetHeight}px`
    el.style.transform = `translate(${alvo.offsetLeft}px, ${alvo.offsetTop}px)`
    const quadro = requestAnimationFrame(() => el.classList.add('animada'))
    return () => cancelAnimationFrame(quadro)
  }, [escolhido, c.ano])

  const texto = c.sequencia === 1 ? '1 mês' : `${exibido} meses`
  return (
    <div className="constancia">
      <div className="constancia-topo">
        <p className="constancia-numero" aria-label={`${c.sequencia} ${c.sequencia === 1 ? 'mês' : 'meses'} investindo em sequência`}>
          <span aria-hidden>{c.sequencia === 1 ? '1 mês' : texto}</span>
          <span className={c.sequencia > 0 ? 'constancia-chama-caixa acesa' : 'constancia-chama-caixa'}>
            <Chama />
          </span>
        </p>
        <span className="constancia-ano">{c.ano}</span>
      </div>
      <p className="constancia-sub">{c.sequencia > 0 ? (c.emAndamento ? 'Investindo consecutivamente' : 'Sua sequência mais recente') : 'Faça um aporte para começar sua sequência'}</p>

      <div className="constancia-grade" ref={grade} role="group" aria-label={`Meses de ${c.ano} com aporte`}>
        <span ref={anel} className="constancia-anel" aria-hidden />
        {c.meses.map((m, i) => {
          const estado = m.naSequencia ? 'na-sequencia' : m.investiu ? 'investiu' : m.futuro ? 'futuro' : 'vazio'
          return (
            <button
              key={m.mes}
              type="button"
              data-mes={m.mes}
              className={`constancia-mes ${estado}`}
              style={{ ['--i' as string]: i }}
              aria-pressed={escolhido === m.mes}
              aria-label={`${nomeDoMes(m.mes)}: ${m.investiu ? `aportou ${formatarReais(m.aportesCentavos)}` : m.futuro ? 'ainda não chegou' : 'sem aporte'}`}
              onClick={() => {
                setEscolhido(m.mes)
                // Tocar num mês com aporte troca o check pelo círculo ("não investi"); tocar de novo desfaz.
                const tinhaAporte = dados.lancamentos.some((l) => l.tipo === 'aporte' && l.data.startsWith(m.mes))
                if (!tinhaAporte || m.futuro) return
                const novo = new Set(desmarcados)
                if (novo.has(m.mes)) novo.delete(m.mes)
                else novo.add(m.mes)
                setDesmarcados(novo)
                localStorage.setItem(CHAVE, JSON.stringify([...novo]))
              }}
            >
              {m.investiu ? (
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              ) : (
                <span className="constancia-ponto" aria-hidden />
              )}
              <span>{ABREV[i]}</span>
            </button>
          )
        })}
      </div>

      <p className="constancia-rodape" aria-live="polite">
        {doEscolhido
          ? doEscolhido.investiu
            ? `${nomeDoMes(doEscolhido.mes)}: ${formatarReais(doEscolhido.aportesCentavos)} aportados. Toque de novo para marcar como "não investi".`
            : doEscolhido.futuro
              ? `${nomeDoMes(doEscolhido.mes)}: ainda não chegou.`
              : desmarcados.has(doEscolhido.mes) ? `${nomeDoMes(doEscolhido.mes)}: marcado como "não investi". Toque de novo para desfazer.` : `${nomeDoMes(doEscolhido.mes)}: nenhum aporte.`
          : c.proxima
            ? `Próxima conquista: ${c.proxima.meta} ${c.proxima.meta === 1 ? 'mês' : 'meses'} consecutivos.`
            : 'Você passou de todas as metas. Continue assim.'}
      </p>
    </div>
  )
}
