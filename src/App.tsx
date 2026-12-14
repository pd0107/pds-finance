import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { supabaseConfigurado } from './lib/supabase'
import { Login } from './paginas/Login'
import { Categorias } from './paginas/Categorias'
import { VisaoGeral } from './paginas/VisaoGeral'
import { Lancamentos } from './paginas/Lancamentos'
import { DetalheTotal } from './paginas/DetalheTotal'
import { Importar } from './paginas/Importar'
import { Investimentos } from './paginas/Investimentos'
import { InvestimentoDetalhe } from './paginas/InvestimentoDetalhe'
import { DadosProvider } from './dados/DadosProvider'
import { EmBreve, Layout } from './componentes/Layout'

function Portao() {
  const { estado } = useAuth()
  if (estado === 'carregando') return <main className="tela-acesso"><p className="sutil">Carregando…</p></main>
  if (estado === 'bloqueado') return <Login />
  return (
    <DadosProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<VisaoGeral />} />
          <Route path="detalhe" element={<DetalheTotal />} />
          <Route path="lancamentos" element={<Lancamentos />} />
          <Route path="importar" element={<Importar />} />
          <Route path="investimentos" element={<Investimentos />} />
          <Route path="investimentos/categoria" element={<InvestimentoDetalhe />} />
          {/* A tela de cartões foi retirada: endereços antigos voltam para o início. */}
          <Route path="cartoes/*" element={<Navigate to="/" replace />} />
          <Route path="ajustes" element={<Categorias />} />
          <Route path="*" element={<EmBreve titulo="Página não encontrada" etapa="—" />} />
        </Route>
      </Routes>
    </DadosProvider>
  )
}

export default function App() {
  if (!supabaseConfigurado) {
    return (
      <main className="tela-acesso">
        <div className="cartao-acesso">
          <h1>Configuração pendente</h1>
          <p className="sutil">
            Defina <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> no arquivo <code>.env.local</code>{' '}
            (veja o README).
          </p>
        </div>
      </main>
    )
  }
  return (
    <BrowserRouter>
      <AuthProvider>
        <Portao />
      </AuthProvider>
    </BrowserRouter>
  )
}
