import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import { api } from './lib/api'
import { AppProvider, useApp } from './lib/store'
import { useScrollMemory } from './lib/scroll'
import { hasTmdb } from './lib/tmdb'
import { Nav, Spinner } from './components/ui'
import Login from './pages/Login'
import Home from './pages/Home'
import Search from './pages/Search'
import Title from './pages/Title'
import MyList from './pages/MyList'
import Suggest from './pages/Suggest'
import Group from './pages/Group'
import Profiles from './pages/Profiles'
import Import from './pages/Import'
import Watch from './pages/Watch'

// Erros fora do React (promessas sem tratamento etc.) também são registrados
function useGlobalErrorLog() {
  useEffect(() => {
    const onError = (e) => api.reportError(e.error || { message: e.message })
    const onRejection = (e) => api.reportError(e.reason || { message: 'unhandledrejection' })
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
}

function Shell() {
  const { user, profile } = useApp()
  const location = useLocation()
  useGlobalErrorLog()
  useScrollMemory()
  if (user === undefined || (user && !profile)) return <div className="boot"><span className="logo big">CINE<span>JUNTOS</span></span><Spinner /></div>
  if (!user) return <Login />
  const watching = location.pathname.startsWith('/trailer/') // tela cheia, sem menus
  return (
    <>
      {!watching && <Nav />}
      {!hasTmdb() && <div className="warn">Falta a chave do TMDB (VITE_TMDB_TOKEN). Veja o README.</div>}
      <main>
        <ErrorBoundary resetKey={location.pathname}>
        <div className="route-fade" key={location.pathname}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/buscar" element={<Search />} />
          <Route path="/t/:type/:id" element={<Title />} />
          <Route path="/trailer/:type/:id" element={<Watch />} />
          <Route path="/lista" element={<MyList />} />
          <Route path="/sugestoes" element={<Suggest />} />
          <Route path="/grupo" element={<Group />} />
          <Route path="/perfis" element={<Profiles />} />
          <Route path="/importar" element={<Import />} />
          <Route path="/entrar/:code" element={<Navigate to="/grupo" replace />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        </div>
        </ErrorBoundary>
      </main>
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Shell />
      </AppProvider>
    </BrowserRouter>
  )
}
