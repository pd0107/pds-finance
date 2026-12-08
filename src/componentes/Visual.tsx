import { useState, type ReactNode } from 'react'
import { formatarReais } from '../dominio/dinheiro'

// Peças visuais compartilhadas (referência: referencias/pravah/DESIGN.md).

/** Grade de losangos 3×3: marcador gráfico discreto. `cheios` diz quais acendem (índices 0–8). */
export function Losangos({ cheios = [0, 2, 4, 6, 8], className = '' }: { cheios?: number[]; className?: string }) {
  return (
    <svg className={`losangos ${className}`} viewBox="0 0 30 30" width="15" height="15" aria-hidden focusable="false">
      {Array.from({ length: 9 }, (_, i) => {
        const x = (i % 3) * 10 + 5
        const y = Math.floor(i / 3) * 10 + 5
        return <path key={i} d={`M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z`} className={cheios.includes(i) ? 'cheio' : 'vazio-l'} />
      })}
    </svg>
  )
}

/** Rótulo curto em maiúsculas, espaçado (classificação de seção). */
export function Etiqueta({ children, escura = false }: { children: ReactNode; escura?: boolean }) {
  return <span className={escura ? 'etiqueta etiqueta-escura' : 'etiqueta'}>{children}</span>
}

/** Título de seção com etiqueta opcional e ação à direita. */
export function Secao(props: { id?: string; etiqueta?: string; titulo: string; acao?: ReactNode; children: ReactNode; className?: string }) {
  const { id, etiqueta, titulo, acao, children, className = '' } = props
  return (
    <section className={`secao ${className}`} aria-labelledby={id}>
      <header className="secao-topo">
        <div className="secao-titulos">
          {etiqueta && <Etiqueta>{etiqueta}</Etiqueta>}
          <h2 id={id} className="titulo-secao">
            {titulo}
          </h2>
        </div>
        {acao}
      </header>
      {children}
    </section>
  )
}

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const eixo = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 2 })
/** 210000 centavos → "2,1 mil" (rótulos curtos do gráfico; o valor completo aparece ao tocar). */
export const reaisCompacto = (centavos: number) => compacto.format(centavos / 100)

/** Topo "redondo" para a escala: 1.870 → 2.000; 430 → 500. */
function escalaBonita(maximo: number): number {
  if (maximo <= 0) return 1
  const pot = 10 ** Math.floor(Math.log10(maximo))
  const passo = [1, 2, 2.5, 5, 10].find((p) => p * pot >= maximo)!
  return passo * pot
}

export type PontoColuna = {
  chave: string
  /** Rótulo curto no eixo (ex.: "nov"). */
  rotulo: string
  /** Nome completo (ex.: "novembro de 2026"). */
  titulo: string
  valorCentavos: number
  semDados?: boolean
  parcial?: boolean
  /** Explicação extra no detalhe (ex.: motivos de dado parcial). */
  nota?: string
}

/**
 * Colunas de uma cor: o ponto escolhido em tinta, os demais em tom neutro; mês parcial com textura listrada.
 * Tocar (ou passar o mouse) numa coluna mostra o valor completo acima do gráfico; "Abrir" troca o mês da tela.
 */
export function GraficoColunas(props: {
  pontos: PontoColuna[]
  escolhido: string
  legenda: string
  aoAbrir?: (chave: string) => void
  textoAbrir?: string
}) {
  const { pontos, escolhido, legenda, aoAbrir, textoAbrir = 'Abrir' } = props
  const [foco, setFoco] = useState<string | null>(null)
  const atual = pontos.find((p) => p.chave === (foco ?? escolhido)) ?? pontos[pontos.length - 1]
  const topo = escalaBonita(Math.max(...pontos.map((p) => p.valorCentavos), 0))
  const linhas = [1, 0.5, 0]

  return (
    <figure className="grafico-colunas">
      <div className="grafico-leitura" aria-live="polite">
        <span className="grafico-leitura-titulo">{atual.titulo}</span>
        <span className="grafico-leitura-valor">{atual.semDados ? 'Sem dados' : formatarReais(atual.valorCentavos)}</span>
        {atual.parcial && !atual.semDados && <span className="selo selo-parcial">Parcial</span>}
        {aoAbrir && atual.chave !== escolhido && (
          <button type="button" className="link" onClick={() => (aoAbrir(atual.chave), setFoco(null))}>
            {textoAbrir} ›
          </button>
        )}
      </div>
      {atual.nota && atual.parcial && <p className="ajuda grafico-nota">{atual.nota}</p>}

      <div className="grafico-area">
        <div className="grafico-grade" aria-hidden>
          {linhas.map((f) => (
            <span key={f} className="grafico-linha" style={{ bottom: `${f * 100}%` }}>
              <span className="grafico-eixo">{f === 0 ? '0' : eixo.format((topo * f) / 100)}</span>
            </span>
          ))}
        </div>
        <div className="grafico-colunas-lista" style={{ gridTemplateColumns: `repeat(${pontos.length}, minmax(0, 1fr))` }}>
          {pontos.map((p) => {
            const altura = p.valorCentavos > 0 ? Math.max((p.valorCentavos / topo) * 100, 1.5) : 0
            const classes = ['grafico-coluna', p.chave === escolhido && 'escolhido', p.chave === atual.chave && 'em-foco', p.parcial && 'parcial', p.semDados && 'sem-dados']
              .filter(Boolean)
              .join(' ')
            return (
              <button
                key={p.chave}
                type="button"
                className={classes}
                aria-pressed={p.chave === atual.chave}
                aria-label={`${p.titulo}: ${p.semDados ? 'sem dados' : formatarReais(p.valorCentavos)}${p.parcial ? ', parcial' : ''}`}
                onClick={() => setFoco(p.chave)}
                onMouseEnter={() => setFoco(p.chave)}
                onFocus={() => setFoco(p.chave)}
              >
                <span className="grafico-trilho">
                  <span className="grafico-valor-curto">{p.semDados ? '—' : reaisCompacto(p.valorCentavos)}</span>
                  <span className="grafico-barra" style={{ height: `${altura}%` }} />
                </span>
                <span className="grafico-rotulo">{p.rotulo}</span>
              </button>
            )
          })}
        </div>
      </div>
      <figcaption className="ajuda">{legenda}</figcaption>
    </figure>
  )
}

/** Ícones da navegação: traço fino, mesmo peso visual. */
export function Icone({ nome }: { nome: 'inicio' | 'gastos' | 'importar' | 'investir' | 'cartoes' | 'ajustes' }) {
  const caminhos: Record<typeof nome, ReactNode> = {
    inicio: (
      <>
        <rect x="3.5" y="3.5" width="7" height="7" />
        <rect x="13.5" y="3.5" width="7" height="7" />
        <rect x="3.5" y="13.5" width="7" height="7" />
        <path d="M17 13.5l3.5 3.5L17 20.5 13.5 17z" />
      </>
    ),
    gastos: <path d="M4 6h16M4 12h16M4 18h10" />,
    importar: (
      <>
        <path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5" />
        <path d="M4 15.5v4h16v-4" />
      </>
    ),
    investir: <path d="M4 19.5h16M6 16l4-5 3 3 5-7M14.5 7H18v3.5" />,
    cartoes: (
      <>
        <rect x="3" y="5.5" width="18" height="13" rx="1.5" />
        <path d="M3 10h18M6.5 15h4" />
      </>
    ),
    ajustes: (
      <>
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2" />
        <circle cx="8" cy="17" r="2" />
      </>
    ),
  }
  return (
    <svg className="icone" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {caminhos[nome]}
    </svg>
  )
}
