import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { useKept, usePaged } from '../lib/paged'
import { Grid } from '../components/ui'
import Icon from '../components/Icon'

export default function Search() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [type, setType] = useKept('search-type', 'all')
  const [debounced, setDebounced] = useState(q)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(q.trim())
      setParams(q.trim() ? { q: q.trim() } : {}, { replace: true })
    }, 350)
    return () => clearTimeout(t)
  }, [q, setParams])

  const res = usePaged(`search:${type}:${debounced}`, (p) => (debounced ? tmdb.search(debounced, type, p) : tmdb.trending(type, p)))

  return (
    <div className="page">
      <div className="search-box">
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.8 4.8-1.4 1.4-4.8-4.8A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z" /></svg>
        <input autoFocus placeholder="Filmes, séries…" value={q} onChange={(e) => setQ(e.target.value)} />
        {q && <button className="icon-btn" onClick={() => setQ('')} aria-label="Limpar"><Icon name="close" size={20} /></button>}
      </div>
      <div className="chips">
        {[['all', 'Tudo'], ['movie', 'Filmes'], ['tv', 'Séries']].map(([k, l]) => (
          <button key={k} className={`chip ${type === k ? 'on' : ''}`} onClick={() => setType(k)}>{l}</button>
        ))}
      </div>
      <h2 className="section-title">{debounced ? `Resultados para “${debounced}”` : 'Em alta'}</h2>
      {res.error && <p className="err">{res.error.message}</p>}
      {!res.loading && !res.error && !res.more && !res.items.length && <p className="muted">Nada encontrado.</p>}
      <Grid items={res.items} loading={res.loading} list={res} />
    </div>
  )
}
