import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatarReais } from '../dominio/dinheiro'
import type { PontoColuna } from './Visual'

export type Periodo = { chave: string; rotulo: string; titulo: string }

const ALTURA = 220
const MARGEM_TOPO = 16
const MARGEM_BASE = 4

/**
 * Curva monotônica (Fritsch–Carlson): suave, mas nunca passa acima/abaixo dos pontos
 * — não inventa picos nem valores negativos entre um mês e outro.
 */
function caminhoSuave(xs: number[], ys: number[]): string {
  const n = xs.length
  if (n === 0) return ''
  if (n === 1) return `M${xs[0]},${ys[0]}`
  const d: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  m.push(d[0])
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2)
  m.push(d[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  let p = `M${xs[0]},${ys[0]}`
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3
    p += ` C${xs[i] + h},${ys[i] + m[i] * h} ${xs[i + 1] - h},${ys[i + 1] - m[i + 1] * h} ${xs[i + 1]},${ys[i + 1]}`
  }
  return p
}

/** Gráfico de linha com área suave, leitura no topo (como app de cotações) e seletor de período. */
export function GraficoLinha(props: {
  pontos: PontoColuna[]
  escolhido: string
  periodos: Periodo[]
  periodo: string
  aoMudarPeriodo: (chave: string) => void
  aoAbrir?: (chave: string) => void
  textoAbrir?: string
  legenda: string
}) {
  const { pontos, escolhido, periodos, periodo, aoMudarPeriodo, aoAbrir, textoAbrir = 'Abrir', legenda } = props
  const idGradiente = useId()
  const caixa = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(600)
  const [foco, setFoco] = useState<number | null>(null)

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setLargura(Math.max(Math.round(e.contentRect.width), 200)))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const iEscolhido = Math.max(pontos.findIndex((p) => p.chave === escolhido), 0)
  const i = foco !== null && foco < pontos.length ? foco : iEscolhido
  const atual = pontos[i]
  const anterior = i > 0 ? pontos[i - 1] : null

  // Escala sempre a partir de zero: área preenchida só é honesta com base em zero.
  const maximo = Math.max(...pontos.map((p) => p.valorCentavos), 1)
  const passo = pontos.length > 1 ? largura / (pontos.length - 1) : 0
  const xDe = (k: number) => (pontos.length > 1 ? k * passo : largura / 2)
  const yDe = (v: number) => MARGEM_TOPO + (1 - v / (maximo * 1.08)) * (ALTURA - MARGEM_TOPO - MARGEM_BASE)
  const xs = pontos.map((_, k) => xDe(k))
  const ys = pontos.map((p) => yDe(p.valorCentavos))
  const linha = caminhoSuave(xs, ys)
  const area = pontos.length > 1 ? `${linha} L${xs[xs.length - 1]},${ALTURA} L${xs[0]},${ALTURA} Z` : ''

  // Rótulos do eixo: no máximo ~6, sempre incluindo o último.
  const salto = Math.max(1, Math.ceil(pontos.length / 6))
  const rotulados = pontos.map((_, k) => (pontos.length - 1 - k) % salto === 0)

  const diferenca = anterior && !anterior.semDados ? atual.valorCentavos - anterior.valorCentavos : null
  const pct = diferenca !== null && anterior && anterior.valorCentavos > 0 ? Math.round((diferenca / anterior.valorCentavos) * 1000) / 10 : null

  function aoMover(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const k = pontos.length > 1 ? Math.round((e.clientX - r.left) / passo) : 0
    setFoco(Math.min(Math.max(k, 0), pontos.length - 1))
  }

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') setFoco(Math.max(i - 1, 0))
    else if (e.key === 'ArrowRight') setFoco(Math.min(i + 1, pontos.length - 1))
    else if (e.key === 'Enter' && aoAbrir) aoAbrir(atual.chave)
    else return
    e.preventDefault()
  }

  return (
    <figure className="grafico-linha-cartao">
      <div className="gl-leitura" aria-live="polite">
        <p className="gl-titulo">Gastos em {atual.titulo}</p>
        <p className="gl-valor">{atual.semDados ? 'Sem dados' : formatarReais(atual.valorCentavos)}</p>
        <p className="gl-variacao">
          {diferenca !== null ? (
            <>
              <span aria-hidden>{diferenca > 0 ? '▲' : diferenca < 0 ? '▼' : '='}</span>{' '}
              <strong>
                {diferenca > 0 ? '+' : diferenca < 0 ? '−' : ''}
                {formatarReais(Math.abs(diferenca))}
                {pct !== null && ` (${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct).toLocaleString('pt-BR')}%)`}
              </strong>{' '}
              vs {anterior!.rotulo}
            </>
          ) : (
            <span>Sem mês anterior para comparar</span>
          )}
          {atual.parcial && <span className="gl-parcial"> · dados parciais</span>}
          {aoAbrir && atual.chave !== escolhido && (
            <button type="button" className="link gl-abrir" onClick={() => aoAbrir(atual.chave)}>
              {textoAbrir} ›
            </button>
          )}
        </p>
      </div>

      <div
        ref={caixa}
        className="gl-area"
        tabIndex={0}
        role="img"
        aria-label={`${legenda} ${pontos.map((p) => `${p.titulo}: ${p.semDados ? 'sem dados' : formatarReais(p.valorCentavos)}`).join('; ')}.`}
        onPointerMove={aoMover}
        onPointerDown={aoMover}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setFoco(null)}
        onKeyDown={aoTeclar}
        onBlur={() => setFoco(null)}
      >
        <svg width={largura} height={ALTURA} viewBox={`0 0 ${largura} ${ALTURA}`} aria-hidden>
          <defs>
            <linearGradient id={idGradiente} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--tinta)" stopOpacity="0.14" />
              <stop offset="100%" stopColor="var(--tinta)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {area && <path d={area} fill={`url(#${idGradiente})`} />}
          <line x1={xs[i]} x2={xs[i]} y1={0} y2={ALTURA} className="gl-guia" />
          <path d={linha} className="gl-traco" />
          {pontos.map((p, k) =>
            p.parcial || p.semDados ? <circle key={p.chave} cx={xs[k]} cy={ys[k]} r={4} className="gl-ponto-vazado" /> : null,
          )}
          <circle cx={xs[iEscolhido]} cy={ys[iEscolhido]} r={4} className="gl-ponto-escolhido" />
          <circle cx={xs[i]} cy={ys[i]} r={6} className="gl-ponto-foco" />
        </svg>
        <div className="gl-eixo" aria-hidden>
          {pontos.map((p, k) =>
            rotulados[k] ? (
              <span key={p.chave} style={{ left: xs[k] }} className={k === i ? 'ativo' : undefined}>
                {p.rotulo}
              </span>
            ) : null,
          )}
        </div>
      </div>

      <div className="gl-periodos" role="radiogroup" aria-label="Período do gráfico">
        {periodos.map((p) => (
          <button
            key={p.chave}
            type="button"
            role="radio"
            aria-checked={p.chave === periodo}
            aria-label={p.titulo}
            className={p.chave === periodo ? 'ativo' : undefined}
            onClick={() => {
              setFoco(null)
              aoMudarPeriodo(p.chave)
            }}
          >
            {p.rotulo}
          </button>
        ))}
      </div>
      <figcaption className="ajuda grafico-nota">{legenda}</figcaption>
    </figure>
  )
}
