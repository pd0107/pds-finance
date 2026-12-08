import { useLayoutEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { DEMO } from '../demo/modo'
import { Logo } from './Logo'
import { Icone } from './Visual'

export const abas = [
  { para: '/', rotulo: 'Visão geral', curto: 'Início', icone: 'inicio' },
  { para: '/lancamentos', rotulo: 'Gastos do dia a dia', curto: 'Gastos', icone: 'gastos' },
  { para: '/importar', rotulo: 'Importar extrato', curto: 'Importar', icone: 'importar' },
  { para: '/investimentos', rotulo: 'Investimentos', curto: 'Investir', icone: 'investir' },
  { para: '/cartoes', rotulo: 'Faturas de cartão', curto: 'Cartões', icone: 'cartoes' },
  { para: '/ajustes', rotulo: 'Ajustes', curto: 'Ajustes', icone: 'ajustes' },
] as const

export function Layout() {
  const { sair } = useAuth()
  // Mantém o mês escolhido ao trocar de aba.
  const [params] = useSearchParams()
  const mes = params.get('mes')
  const busca = mes ? `?mes=${mes}` : ''
  const { nav, indicador } = useIndicadorDeAba()
  return (
    <div className="app">
      <nav ref={nav} className="navegacao" aria-label="Navegação principal">
        <span ref={indicador} className="aba-indicador" aria-hidden />
        <div className="marca">
          <Logo altura={28} />
          <span className="marca-nome">PD's finance</span>
        </div>
        {abas.map((a) => (
          <NavLink key={a.para} to={a.para + busca} end={a.para === '/'} className="aba">
            <Icone nome={a.icone} />
            <span className="rotulo">{a.rotulo}</span>
            <span className="rotulo-curto">{a.curto}</span>
          </NavLink>
        ))}
        <div className="conta">
          <button className="secundario botao-pequeno" onClick={sair}>
            {DEMO ? 'Reiniciar demo' : 'Sair'}
          </button>
        </div>
      </nav>
      <header className="topo-celular">
        <Logo altura={20} />
        <span className="marca-nome">PD's finance</span>
      </header>
      <main className="conteudo">
        {DEMO && (
          <p className="faixa-demo">
            Demonstração com dados fictícios. O que você mudar fica só neste navegador.{' '}
            <button type="button" className="link link-inline" onClick={sair}>
              Recomeçar
            </button>
          </p>
        )}
        <Outlet />
      </main>
    </div>
  )
}

/** Move a pílula de fundo até a aba ativa; o CSS anima o deslizamento. */
function useIndicadorDeAba() {
  const nav = useRef<HTMLElement>(null)
  const indicador = useRef<HTMLSpanElement>(null)
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    const barra = nav.current
    const pilula = indicador.current
    if (!barra || !pilula) return
    const posicionar = () => {
      const ativa = barra.querySelector<HTMLElement>('.aba.active')
      pilula.style.opacity = ativa ? '1' : '0'
      if (!ativa) return
      pilula.style.width = `${ativa.offsetWidth}px`
      pilula.style.height = `${ativa.offsetHeight}px`
      pilula.style.transform = `translate(${ativa.offsetLeft}px, ${ativa.offsetTop}px)`
    }
    posicionar()
    // Liga a animação só depois do primeiro posicionamento (evita a pílula "voar" ao abrir o app).
    const quadro = requestAnimationFrame(() => pilula.classList.add('animada'))
    const obs = new ResizeObserver(posicionar)
    obs.observe(barra)
    barra.querySelectorAll('.aba').forEach((a) => obs.observe(a))
    return () => {
      cancelAnimationFrame(quadro)
      obs.disconnect()
    }
  }, [pathname])

  return { nav, indicador }
}

export function EmBreve({ titulo, etapa }: { titulo: string; etapa: string }) {
  return (
    <section>
      <h1>{titulo}</h1>
      <p className="sutil">Esta tela chega na {etapa} do plano.</p>
    </section>
  )
}
