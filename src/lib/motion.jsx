import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// Vibração curtinha nas ações principais (Android; no iPhone o navegador ignora)
export function haptic(ms = 8) {
  try {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate?.(ms)
  } catch { /* sem suporte */ }
}

// Indicador que desliza até o item ativo (seletores e abas).
// Escreve --ind-x e --ind-w no container; o CSS desenha o indicador com transição.
export function useIndicator(activeKey) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () => {
      const on = el.querySelector('[data-active="true"]')
      if (!on) return el.style.setProperty('--ind-w', '0px')
      el.style.setProperty('--ind-x', `${on.offsetLeft}px`)
      el.style.setProperty('--ind-y', `${on.offsetTop}px`)
      el.style.setProperty('--ind-w', `${on.offsetWidth}px`)
      el.style.setProperty('--ind-h', `${on.offsetHeight}px`)
      // primeira vez: posiciona sem animar
      if (!el.dataset.ready) requestAnimationFrame(() => (el.dataset.ready = '1'))
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    return () => ro.disconnect()
  }, [activeKey])
  return ref
}

// Número que sobe contando até o valor (ex.: tempo juntos)
export function useCountUp(target, ms = 900) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setV(target)
    const start = performance.now()
    const a = from.current
    let raf
    const step = (t) => {
      const p = Math.min(1, (t - start) / ms)
      const e = 1 - Math.pow(1 - p, 3)
      setV(a + (target - a) * e)
      if (p < 1) raf = requestAnimationFrame(step)
      else from.current = target
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

// Número que troca rolando (para cima quando aumenta, para baixo quando diminui)
export function Ticker({ value }) {
  const prev = useRef(value)
  const dir = value >= prev.current ? 'up' : 'down'
  useEffect(() => {
    prev.current = value
  }, [value])
  return (
    <span className="ticker">
      <span key={value} className={`ticker-n ${dir}`}>{value}</span>
    </span>
  )
}

// Imagem que aparece suave quando termina de carregar
export function FadeImg({ className = '', ...props }) {
  const [loaded, setLoaded] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (ref.current?.complete && ref.current.naturalWidth) setLoaded(true)
  }, [props.src])
  return <img ref={ref} className={`fade-img ${loaded ? 'loaded' : ''} ${className}`} onLoad={() => setLoaded(true)} {...props} />
}
