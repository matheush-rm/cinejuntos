import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

// Listas que carregam mais conforme a pessoa rola.
// Ficam guardadas enquanto o app está aberto: ao voltar de um filme, a lista reaparece como estava.
const lists = new Map() // chave -> { items, page, more, loading, error }
const listeners = new Set()
const EMPTY = { items: [], page: 0, more: true, loading: false, error: null }
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
const put = (key, state) => {
  lists.set(key, state)
  listeners.forEach((fn) => fn())
}
const idOf = (r) => `${r.media_type}:${r.tmdb_id}`

// key identifica a lista (null = ainda não carregar); fetchPage(n) devolve { items, more }
export function usePaged(key, fetchPage) {
  const state = useSyncExternalStore(subscribe, () => lists.get(key))
  const loadMore = useCallback(async () => {
    const cur = lists.get(key) || EMPTY
    if (!key || cur.loading || !cur.more) return
    put(key, { ...cur, loading: true, error: null })
    try {
      const { items, more } = await fetchPage(cur.page + 1)
      // O TMDB às vezes repete títulos entre páginas
      const merged = [...new Map([...cur.items, ...items].map((r) => [idOf(r), r])).values()]
      put(key, { items: merged, page: cur.page + 1, more, loading: false, error: null })
    } catch (error) {
      console.error(error)
      put(key, { ...cur, loading: false, error })
    }
    // fetchPage depende só do que já está na chave
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    if (key && !lists.get(key)?.page) loadMore()
  }, [key, loadMore])

  const s = state || EMPTY
  return {
    items: s.items,
    loading: Boolean(key) && !s.page && !s.error,
    loadingMore: s.loading && s.page > 0,
    more: s.more,
    error: s.error,
    loadMore,
  }
}

// useState que sobrevive à troca de tela (ex.: abrir um filme e voltar para Sugestões)
const kept = new Map()
export function useKept(name, initial) {
  const [value, setValue] = useState(() => (kept.has(name) ? kept.get(name) : initial))
  useEffect(() => {
    kept.set(name, value)
  }, [name, value])
  return [value, setValue]
}
