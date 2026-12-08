import { useEffect, useState } from 'react'
import { useDados } from '../dados/DadosProvider'
import { DEMO } from '../demo/modo'
import { linhasParaBackup } from '../dados/repositorio'
import { csvComprasCartao, csvLancamentos, montarBackup, nomeDoArquivo, TABELAS_BACKUP } from '../dominio/exportacao'
import { mensagemDeErro } from '../lib/erros'

/** Gera o arquivo no próprio aparelho e oferece para salvar. Nada passa por outro servidor. */
function baixar(conteudo: string, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Backup() {
  const { dados } = useDados()
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)

  async function backupJson() {
    setErro('')
    setGerando(true)
    try {
      const agora = new Date()
      const backup = montarBackup(await linhasParaBackup(TABELAS_BACKUP), agora)
      baixar(JSON.stringify(backup, null, 2), nomeDoArquivo('financas-backup', 'json', agora), 'application/json')
    } catch (e) {
      setErro(mensagemDeErro(e))
    } finally {
      setGerando(false)
    }
  }

  return (
    <>
      <h2 className="titulo-secao espaco-acima">Backup</h2>
      <p className="ajuda">
        Seus dados são seus. O backup completo (JSON) tem tudo o que está no app e serve para guardar ou levar para outro lugar. Os CSV abrem
        no Excel e no Google Planilhas. Os arquivos são gerados neste aparelho.
      </p>
      <div className="acoes acoes-backup">
        <button type="button" disabled={gerando} onClick={() => void backupJson()}>
          {gerando ? 'Gerando…' : 'Baixar backup completo (JSON)'}
        </button>
        <button
          type="button"
          className="secundario"
          disabled={!dados}
          onClick={() => dados && baixar(csvLancamentos(dados), nomeDoArquivo('financas-lancamentos', 'csv', new Date()), 'text/csv;charset=utf-8')}
        >
          Lançamentos da conta (CSV)
        </button>
        <button
          type="button"
          className="secundario"
          disabled={!dados}
          onClick={() => dados && baixar(csvComprasCartao(dados), nomeDoArquivo('financas-cartoes', 'csv', new Date()), 'text/csv;charset=utf-8')}
        >
          Compras do cartão (CSV)
        </button>
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </>
  )
}

type EventoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

export function Instalacao() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null)
  const instalado = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)

  useEffect(() => {
    const aoOferecer = (e: Event) => {
      e.preventDefault()
      setEvento(e as EventoInstalar)
    }
    window.addEventListener('beforeinstallprompt', aoOferecer)
    return () => window.removeEventListener('beforeinstallprompt', aoOferecer)
  }, [])

  return (
    <>
      <h2 className="titulo-secao espaco-acima">Instalar no celular</h2>
      {instalado ? (
        <p className="ajuda">O app já está instalado neste aparelho.</p>
      ) : evento ? (
        <button
          type="button"
          onClick={async () => {
            await evento.prompt()
            await evento.userChoice
            setEvento(null)
          }}
        >
          Instalar o app
        </button>
      ) : (
        <ul className="ajuda lista-passos">
          <li className={ios ? 'destaque-passo' : undefined}>
            <strong>iPhone (Safari):</strong> toque em Compartilhar (quadrado com seta) → <em>Adicionar à Tela de Início</em>.
          </li>
          <li className={!ios ? 'destaque-passo' : undefined}>
            <strong>Android (Chrome):</strong> menu ⋮ → <em>Instalar app</em> (ou <em>Adicionar à tela inicial</em>).
          </li>
          <li>
            <strong>Computador (Chrome ou Edge):</strong> ícone de instalar na barra de endereço.
          </li>
        </ul>
      )}
      <p className="ajuda">
        Instalado, ele abre em tela cheia, com ícone próprio{DEMO ? '.' : ', e continua conectado (a senha só é pedida se você sair).'}
      </p>
    </>
  )
}
