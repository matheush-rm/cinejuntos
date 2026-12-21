import { useSyncExternalStore } from 'react'

// Tema: "auto" (segue o aparelho), "light" ou "dark". A escolha fica salva neste navegador.
// O index.html aplica o tema antes de o app carregar, para a tela não piscar.
const KEY = 'cj-theme'
const systemLight = matchMedia('(prefers-color-scheme: light)')
const listeners = new Set()

export const THEMES = [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']]

function read() {
  try {
    const t = localStorage.getItem(KEY)
    return t === 'light' || t === 'dark' ? t : 'auto'
  } catch {
    return 'auto'
  }
}

let choice = read()

function apply() {
  const theme = choice === 'auto' ? (systemLight.matches ? 'light' : 'dark') : choice
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#ffffff' : '#141414'
}

export function setTheme(next) {
  choice = next
  try {
    if (next === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch { /* sem armazenamento: vale só até fechar */ }
  apply()
  listeners.forEach((l) => l())
}

// O aparelho trocou de tema (ex.: modo noturno automático) com o app aberto
systemLight.addEventListener('change', apply)
// Trocou em outra aba
window.addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return
  choice = read()
  apply()
  listeners.forEach((l) => l())
})
apply()

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useTheme = () => useSyncExternalStore(subscribe, () => choice)
