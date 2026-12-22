import { useSyncExternalStore } from 'react'

// API do player do YouTube: só é baixada quando algum trailer vai tocar
let loading
export function loadYouTube() {
  loading ||= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT)
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      loading = null // sem internet ou bloqueado: deixa tentar de novo depois
      s.remove()
      reject(new Error('Não deu para carregar o player do YouTube'))
    }
    document.head.append(s)
  })
  return loading
}

// Cria um player dentro de `host`. O YouTube troca o elemento que recebe por um iframe,
// então ele ganha um só dele, fora do controle do React.
export function createPlayer(YT, host, videoId, { vars, events }) {
  const el = document.createElement('div')
  host.replaceChildren(el)
  return new YT.Player(el, {
    host: 'https://www.youtube-nocookie.com',
    videoId,
    width: '100%',
    height: '100%',
    playerVars: { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1, rel: 0, origin: location.origin, ...vars },
    events,
  })
}

export const YT_STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 }

// Prévias não tocam sozinhas para quem pediu menos movimento ou economia de dados
export const canAutoplay = () =>
  !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData

// Estado compartilhado: som ligado nas prévias (vale até fechar o app) e se há um cartão de prévia aberto
function shared(value) {
  const subs = new Set()
  return {
    get: () => value,
    set: (v) => { value = v; subs.forEach((f) => f()) },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f) },
  }
}
export const sound = shared(false)
export const cardOpen = shared(false)
export const useShared = (s) => useSyncExternalStore(s.subscribe, s.get)
