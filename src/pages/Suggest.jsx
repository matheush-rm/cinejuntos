import { useEffect, useState } from 'react'
import * as tmdb from '../lib/tmdb'
import { api, wantToWatch } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { useKept, usePaged } from '../lib/paged'
import { groupInsights, topGenres } from '../lib/stats'
import { Grid, More, Poster, Spinner } from '../components/ui'
import Icon from '../components/Icon'
import Segmented from '../components/Segmented'
import { haptic } from '../lib/motion'

// Botão "+" da capa: vira check depois de adicionar
function AddButton({ onAdd, listed }) {
  const [added, setAdded] = useState(false)
  const done = listed || added
  return (
    <button className={`add-btn morph ${done ? 'on' : ''}`} aria-label="Adicionar à lista do grupo"
      onClick={async (e) => { e.preventDefault(); if (done) return; haptic(); if (await onAdd()) setAdded(true) }}>
      <Icon name="plus" size={18} className="m-a" /><Icon name="check" size={18} className="m-b" />
    </button>
  )
}

// Grade que carrega mais ao rolar e avisa quando não sobrou nada
function Results({ list, items, loading, render }) {
  return (
    <>
      <Grid items={items} loading={loading} render={render} list={list} />
      {!loading && !items.length && !list.more && !list.error && <p className="muted">Nenhum título novo por aqui.</p>}
    </>
  )
}

export default function Suggest() {
  const { user, group, members, memberIds, notify } = useApp()
  const [mode, setMode] = useKept('sug-mode', 'grupo')
  const [type, setType] = useKept('sug-type', 'movie')
  const entries = useAsync(() => api.getEntries(memberIds), [memberIds.join()])
  const genreList = useAsync(() => tmdb.genres(type), [type])
  const [picked, setPicked] = useKept('sug-genres', [])
  const [seed, setSeed] = useKept('sug-seed', null)
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  const found = usePaged(term.length > 1 ? `search:all:${term}` : null, (p) => tmdb.search(term, 'all', p))
  // Os gêneros de filmes e de séries são diferentes
  const changeType = (t) => { if (t !== type) setPicked([]); setType(t) }

  const seen = new Set((entries.data || []).filter((e) => e.status !== 'quero_ver').map((e) => `${e.media_type}:${e.tmdb_id}`))
  const fresh = (list) => (list || []).filter((r) => !seen.has(`${r.media_type}:${r.tmdb_id}`))

  // Pro grupo: gêneros mais assistidos em comum + títulos com nota alta
  const insights = entries.data && groupInsights(members, entries.data)
  const favGenres = insights ? (insights.common.length ? insights.common : topGenres(insights.groupProfile, 3).map(([g]) => g)) : []
  const ready = entries.data && genreList.data
  const favIds = ready ? favGenres.map((n) => genreList.data.find((g) => g.name === n)?.id).filter(Boolean).slice(0, 2) : []
  const loved = ready ? entries.data.filter((e) => e.score >= 8 && e.media_type === type).slice(0, 3).map((e) => e.tmdb_id) : []
  const groupRecs = usePaged(ready ? `group:${type}:${favIds}:${loved}` : null, async (p) => {
    const lists = await Promise.all([
      favIds.length ? tmdb.byGenres(type, favIds, p) : tmdb.topRated(type, p),
      // Depois de algumas páginas as recomendações por título perdem a relação: segue só pelos gêneros
      ...(p <= 5 ? loved.map((id) => tmdb.recommendations(type, id, p)) : []),
    ])
    // Intercala as fontes (os repetidos saem no usePaged)
    const items = Array.from({ length: 20 }, (_, i) => lists.map((l) => l.items[i])).flat().filter(Boolean)
    return { items, more: lists.some((l) => l.more) }
  })

  const byGenre = usePaged(picked.length ? `genre:${type}:${picked}` : null, (p) => tmdb.byGenres(type, picked, p))
  const bySeed = usePaged(seed ? `seed:${seed.media_type}:${seed.tmdb_id}` : null, (p) => tmdb.recommendations(seed.media_type, seed.tmdb_id, p))

  const watchlist = useAsync(() => (group ? api.getWatchlist(group.id) : []), [group?.id])
  const [roulette, setRoulette] = useState(null)
  const [spinning, setSpinning] = useState(false)
  // Roleta: passa rápido por vários títulos e desacelera até parar no sorteado
  function spin() {
    const list = watchlist.data || []
    if (!list.length) return
    setSpinning(true)
    const final = list[Math.floor(Math.random() * list.length)]
    const steps = Math.min(14, 6 + list.length)
    let i = 0
    const tick = () => {
      i++
      if (i >= steps) {
        setRoulette(final)
        setSpinning(false)
        haptic(20)
        return
      }
      setRoulette(list[Math.floor(Math.random() * list.length)])
      haptic(3)
      setTimeout(tick, 50 + i * i * 4)
    }
    tick()
  }

  async function add(item) {
    if (!group) return notify('Crie ou entre em um grupo primeiro')
    try {
      await wantToWatch(group, user.id, item)
      notify(`“${item.title}” na lista de ${group.name}`)
      watchlist.reload()
      return true
    } catch (e) {
      notify(e.message)
    }
  }
  const listed = new Set((watchlist.data || []).map((w) => `${w.media_type}:${w.tmdb_id}`))
  const card = (it) => (
    <Poster key={`${it.media_type}${it.tmdb_id}`} item={it}>
      <AddButton listed={listed.has(`${it.media_type}:${it.tmdb_id}`)} onAdd={() => add(it)} />
    </Poster>
  )

  return (
    <div className="page vstack">
      <h1 className="section-title">Sugestões</h1>
      <div className="pills" role="tablist">
        {[['grupo', 'Para o grupo'], ['titulo', 'Por título'], ['tema', 'Por tema'], ['roleta', 'Roleta']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>
        ))}
      </div>
      {mode !== 'titulo' && mode !== 'roleta' && (
        <Segmented className="toggle" label="Tipo" value={type} onChange={changeType} options={[['movie', 'Filmes'], ['tv', 'Séries']]} />
      )}

      {mode === 'grupo' && (
        <>
          <p className="muted">
            {favGenres.length
              ? <>Baseado no que {members.length > 1 ? 'vocês' : 'você'} mais {members.length > 1 ? 'assistem' : 'assiste'}: <strong>{favGenres.join(', ')}</strong>, e nos títulos com nota 8+. Já vistos ficam de fora.</>
              : 'Marque e avalie alguns títulos para as sugestões ficarem com a cara de vocês. Por enquanto: os mais bem avaliados.'}
          </p>
          <Results list={groupRecs} items={fresh(groupRecs.items)} loading={groupRecs.loading || entries.loading || genreList.loading} render={card} />
        </>
      )}

      {mode === 'titulo' && (
        <>
          {!seed ? (
            <>
              <div className="search-box"><Icon name="search" size={20} /><input placeholder="Um filme ou série que vocês amaram…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /></div>
              <div className="pick-list">
                {found.items.map((r) => (
                  <button key={`${r.media_type}${r.tmdb_id}`} className="pick" onClick={() => setSeed(r)}>
                    {r.poster_path ? <img src={tmdb.img(r.poster_path, 'w92')} alt="" /> : <div className="noimg sm" />}
                    <span>{r.title} <span className="muted">({r.year || '—'}) · {r.media_type === 'movie' ? 'Filme' : 'Série'}</span></span>
                  </button>
                ))}
              </div>
              {term.length > 1 && !found.loading && !found.more && !found.items.length && <p className="muted">Nada encontrado.</p>}
              {term.length > 1 && <More list={found} />}
              {(entries.data || []).filter((e) => e.score >= 8).length > 0 && !q && (
                <>
                  <h3 className="label">Ou a partir dos favoritos do grupo</h3>
                  <div className="chips wrap">
                    {[...new Map(entries.data.filter((e) => e.score >= 8).map((e) => [`${e.media_type}${e.tmdb_id}`, e])).values()].slice(0, 12).map((e) => (
                      <button key={`${e.media_type}${e.tmdb_id}`} className="chip" onClick={() => setSeed({ ...e.titles, media_type: e.media_type, tmdb_id: e.tmdb_id })}>
                        {e.titles?.title} · {e.score}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="seed">
                <span>Parecidos com <strong>{seed.title}</strong></span>
                <button className="btn small gray" onClick={() => { setSeed(null); setQ('') }}>Trocar</button>
              </div>
              <Results list={bySeed} items={fresh(bySeed.items)} loading={bySeed.loading} render={card} />
            </>
          )}
        </>
      )}

      {mode === 'tema' && (
        <>
          <div className="chips wrap">
            {(genreList.data || []).map((g) => (
              <button key={g.id} className={`chip ${picked.includes(g.id) ? 'on' : ''}`}
                onClick={() => setPicked(picked.includes(g.id) ? picked.filter((x) => x !== g.id) : [...picked, g.id])}>
                {g.name}
              </button>
            ))}
          </div>
          {picked.length === 0 ? <p className="muted">Escolha um ou mais temas (combina todos).</p> : <Results list={byGenre} items={fresh(byGenre.items)} loading={byGenre.loading} render={card} />}
        </>
      )}

      {mode === 'roleta' && (
        <div className="roulette">
          <p className="muted">Não conseguem decidir? Sorteio da lista {group ? `de ${group.name}` : 'do grupo'}.</p>
          {watchlist.loading && !watchlist.data ? <Spinner /> : !watchlist.data?.length ? (
            <p className="muted">A lista do grupo está vazia.</p>
          ) : (
            <>
              <button className="btn red" disabled={spinning} onClick={spin}><Icon name="shuffle" size={20} className={spinning ? 'spin' : ''} /> {spinning ? 'Sorteando…' : roulette ? 'Sortear de novo' : 'Sortear'}</button>
              {roulette && (
                <div className={`roulette-pick ${spinning ? 'spinning' : 'landed'}`} key={spinning ? 'spin' : `${roulette.media_type}${roulette.tmdb_id}`}>
                  <Poster item={roulette} />
                  <h2>{roulette.titles?.title}</h2>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
