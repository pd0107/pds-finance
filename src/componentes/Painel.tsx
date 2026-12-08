import { useEffect, useRef, type ReactNode } from 'react'

/** Janela sobreposta (tela cheia no celular). Fecha com Esc ou no botão. */
export function Painel({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])

  return (
    <dialog ref={ref} className="painel" onCancel={(e) => (e.preventDefault(), aoFechar())} aria-labelledby="titulo-painel">
      <header className="painel-topo">
        <h2 id="titulo-painel">{titulo}</h2>
        <button type="button" className="secundario icone-botao" onClick={aoFechar} aria-label="Fechar">
          ✕
        </button>
      </header>
      {children}
    </dialog>
  )
}
