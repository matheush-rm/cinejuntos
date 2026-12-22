import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

const saved = new Map() // location.key -> posição

// Tela nova começa no topo; ao voltar, retoma de onde a pessoa estava
export function useScrollMemory() {
  const { key, pathname } = useLocation()
  const navType = useNavigationType()
  const current = useRef({ key, pathname })

  useEffect(() => {
    history.scrollRestoration = 'manual'
    const onScroll = () => saved.set(current.current.key, window.scrollY)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useLayoutEffect(() => {
    const prev = current.current
    current.current = { key, pathname }
    if (prev.key === key) return
    if (prev.pathname === pathname) {
      // Só mudou o ?q= da busca: continua onde está
      saved.set(key, window.scrollY)
      return
    }
    const y = navType === 'POP' ? saved.get(key) || 0 : 0
    window.scrollTo(0, 0)
    if (!y) return
    // O conteúdo pode demorar um pouco para aparecer: espera a página ter altura suficiente
    const deadline = performance.now() + 2500
    let raf
    const stop = () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
    }
    const attempt = () => {
      const fits = document.documentElement.scrollHeight - window.innerHeight >= y
      if (fits || performance.now() > deadline) {
        window.scrollTo(0, y)
        stop()
      } else raf = requestAnimationFrame(attempt)
    }
    window.addEventListener('wheel', stop, { passive: true })
    window.addEventListener('touchstart', stop, { passive: true })
    attempt()
    return stop
  }, [key, pathname, navType])
}
