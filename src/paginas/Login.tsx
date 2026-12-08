import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { mensagemDeErro } from '../lib/erros'
import { EMAIL_ACESSO } from '../auth/AuthProvider'
import { Logo } from '../componentes/Logo'

export function Login() {
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: EMAIL_ACESSO, password: senha })
    setEnviando(false)
    if (error) {
      setErro(/invalid login credentials/i.test(error.message) ? 'Senha incorreta.' : mensagemDeErro(error))
      setSenha('')
    }
  }

  return (
    <main className="tela-acesso">
      <form className="cartao-acesso" onSubmit={entrar}>
        <Logo altura={40} className="logo-acesso" />
        <h1>PD's finance</h1>
        {/* Campo de usuário oculto: ajuda o gerenciador de senhas a salvar e preencher a senha. */}
        <input type="text" name="username" autoComplete="username" value={EMAIL_ACESSO} readOnly hidden />
        <label>
          Senha
          <input
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
        </label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button type="submit" disabled={enviando || !senha}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
