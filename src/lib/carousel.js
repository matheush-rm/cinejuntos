import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const saved = new Map() // fileira -> primeira capa visível, para retomar ao voltar
const CLONES = 12 // cópias em cada ponta: mais que uma tela cheia de capas

// Fileira que dá a volta em si mesma. As pontas têm cópias das capas do lado oposto:
// a rolagem entra nas cópias e, quando para, pula sem animação para as capas de verdade.
export function useCarousel(id, count) {
  const track = useRef(null)
  const index = useRef(saved.get(id) || 0)
  const target = useRef(null) // destino da animação das setas
  const touching = useRef(false)
  const timer = useRef(null)
  const [loops, setLoops] = useState(false)
  // Como na Netflix, à esquerda não aparece nada até a pessoa mexer na fileira
  const [moved, setMoved] = useState(index.current > 0)
  const clones = loops ? Math.min(count, CLONES) : 0

  const measure = useCallback(() => {
    const el = track.current
    const cards = el.querySelectorAll('.poster')
    const css = getComputedStyle(el)
    const gap = parseFloat(css.columnGap) || 0
    const n = cards.length
    // Média entre a primeira e a última: offsetLeft é arredondado e o erro somaria ao longo da fileira
    const step = n > 1 ? (cards[n - 1].offsetLeft - cards[0].offsetLeft) / (n - 1) : cards[0].offsetWidth + gap
    const inner = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
    return { step, perPage: Math.max(1, Math.floor((inner + gap) / step + 0.05)) }
  }, [])

  // Pulo invisível: sem o encaixe automático, que mexeria na posição
  const jump = (left) => {
    const el = track.current
    el.style.scrollSnapType = 'none'
    el.scrollLeft = left
  }

  const settle = useCallback(() => {
    const el = track.current
    if (!el || !clones || touching.current) return
    const { step } = measure()
    const at = Math.round(el.scrollLeft / step) - clones
    const real = ((at % count) + count) % count
    if (real !== at) jump(el.scrollLeft + (real - at) * step)
    el.style.scrollSnapType = ''
    target.current = null
    index.current = real
    if (id) saved.set(id, real)
    if (at !== 0) setMoved(true)
  }, [clones, count, id, measure])

  const settleSoon = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(settle, 120)
  }, [settle])
  useEffect(() => () => clearTimeout(timer.current), [settleSoon])

  // Posiciona ao montar, quando muda a quantidade de capas e quando muda o tamanho da tela
  useLayoutEffect(() => {
    const el = track.current
    if (!el || !count) return
    let width
    const place = () => {
      if (el.clientWidth === width || !el.clientWidth) return
      width = el.clientWidth
      const { step, perPage } = measure()
      setLoops(count > perPage)
      index.current = Math.min(index.current, count - 1)
      target.current = null
      el.scrollLeft = clones ? (clones + index.current) * step : 0
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    return () => ro.disconnect()
  }, [count, clones, measure])

  const slide = (dir) => {
    const { step, perPage } = measure()
    const last = count - perPage // primeira capa da última página
    let from = target.current ?? index.current
    // Clique rápido, com a animação anterior ainda entrando nas cópias
    const real = ((from % count) + count) % count
    if (real !== from) jump(track.current.scrollLeft + (real - from) * step)
    from = real
    // A última página encosta no fim; dela, a próxima volta ao começo (e vice-versa)
    const to = dir > 0
      ? from >= last ? count : Math.min(from + perPage, last)
      : from <= 0 ? last - count : Math.max(from - perPage, 0)
    target.current = to
    if (id) saved.set(id, ((to % count) + count) % count) // já vale se abrirem um filme no meio da animação
    track.current.scrollTo({ left: (clones + to) * step, behavior: 'smooth' })
    settleSoon()
  }

  // Carrega já as imagens da fileira em uso, para a volta não mostrar capas piscando
  const warm = () => {
    track.current?.querySelectorAll('img[loading="lazy"]').forEach((i) => {
      if (i.clientWidth) i.loading = 'eager'
    })
  }

  return {
    clones,
    moved,
    slide,
    track: {
      ref: track,
      onScroll: () => {
        if (!clones) return
        if (!moved && track.current.scrollLeft < clones * measure().step - 8) setMoved(true)
        settleSoon()
      },
      onPointerEnter: warm,
      onTouchStart: () => { touching.current = true },
      onTouchEnd: () => { touching.current = false; settleSoon() },
      onTouchCancel: () => { touching.current = false; settleSoon() },
    },
  }
}
