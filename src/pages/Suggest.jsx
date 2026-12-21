import { useEffect, useState } from 'react'
import * as tmdb from '../lib/tmdb'
import { api, ensureTitle } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { groupInsights, topGenres } from '../lib/stats'
import { Grid, Poster, Spinner } from '../components/ui'
import Icon from '../components/Icon'
import Segmented from '../components/Segmented'
import { haptic } from '../lib/motion'

// Botão "+" da capa: vira check depois de adicionar
function AddButton({ onAdd }) {
  const [done, setDone] = useState(false)
  return (
    <button className={`add-btn morph ${done ? 'on' : ''}`} aria-label="Adicionar à lista do grupo"
      onClick={async (e) => { e.preventDefault(); if (done) return; haptic(); await onAdd(); setDone(true) }}>
      <Icon name="plus" size={18} className="m-a" /><Icon name="check" size={18} className="m-b" />
    </button>
  )
}

export default function Suggest() {
  const { group, members, memberIds, notify } = useApp()
  const [mode, setMode] = useState('grupo')
  const [type, setType] = useState('movie')
  const entries = useAsync(() => api.getEntries(memberIds), [memberIds.join()])
  const genreList = useAsync(() => tmdb.genres(type), [type])
  const [picked, setPicked] = useState([])
  const [seed, setSeed] = useState(null)
  const [q, setQ] = useState('')
  const found = useAsync(() => (q.trim().length > 1 ? tmdb.search(q.trim()) : []), [q])
  useEffect(() => {
    setPicked([])
  }, [type])

  const seen = new Set((entries.data || []).filter((e) => e.status !== 'quero_ver').map((e) => `${e.media_type}:${e.tmdb_id}`))
  const fresh = (list) => (list || []).filter((r) => !seen.has(`${r.media_type}:${r.tmdb_id}`))

  // Pro grupo: gêneros mais assistidos em comum + títulos com nota alta
  const insights = entries.data && groupInsights(members, entries.data)
  const favGenres = insights ? (insights.common.length ? insights.common : topGenres(insights.groupProfile, 3).map(([g]) => g)) : []
  const groupRecs = useAsync(async () => {
    if (!entries.data || !genreList.data) return []
    const ids = favGenres.map((n) => genreList.data.find((g) => g.name === n)?.id).filter(Boolean).slice(0, 2)
    const loved = entries.data.filter((e) => e.score >= 8 && e.media_type === type).slice(0, 3)
    const lists = await Promise.all([
      ids.length ? tmdb.discover(type, ids) : tmdb.topRated(type),
      ...loved.map((e) => tmdb.recommendations(e.media_type, e.tmdb_id)),
    ])
    // Intercala as fontes e remove repetidos
    const out = [], keys = new Set()
    for (let i = 0; i < 20; i++) for (const l of lists) {
      const r = l[i]
      if (r && !keys.has(r.tmdb_id)) { keys.add(r.tmdb_id); out.push(r) }
    }
    return out
  }, [entries.data, genreList.data, type, favGenres.join()])

  const byGenre = useAsync(() => (picked.length ? tmdb.discover(type, picked) : []), [type, picked.join()])
  const bySeed = useAsync(() => (seed ? tmdb.recommendations(seed.media_type, seed.tmdb_id) : []), [seed?.media_type, seed?.tmdb_id])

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
      await ensureTitle(item.media_type, item.tmdb_id)
      await api.addToWatchlist(group.id, item.media_type, item.tmdb_id)
      notify(`“${item.title}” na lista de ${group.name}`)
    } catch (e) {
      notify(e.message)
    }
  }
  const card = (it) => (
    <Poster key={`${it.media_type}${it.tmdb_id}`} item={it}>
      <AddButton onAdd={() => add(it)} />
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
        <Segmented className="toggle" label="Tipo" value={type} onChange={setType} options={[['movie', 'Filmes'], ['tv', 'Séries']]} />
      )}

      {mode === 'grupo' && (
        <>
          <p className="muted">
            {favGenres.length
              ? <>Baseado no que {members.length > 1 ? 'vocês' : 'você'} mais {members.length > 1 ? 'assistem' : 'assiste'}: <strong>{favGenres.join(', ')}</strong>, e nos títulos com nota 8+. Já vistos ficam de fora.</>
              : 'Marque e avalie alguns títulos para as sugestões ficarem com a cara de vocês. Por enquanto: os mais bem avaliados.'}
          </p>
          <Grid items={fresh(groupRecs.data)} loading={groupRecs.loading || entries.loading} render={card} />
        </>
      )}

      {mode === 'titulo' && (
        <>
          {!seed ? (
            <>
              <div className="search-box"><Icon name="search" size={20} /><input placeholder="Um filme ou série que vocês amaram…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /></div>
              <div className="pick-list">
                {(found.data || []).slice(0, 8).map((r) => (
                  <button key={`${r.media_type}${r.tmdb_id}`} className="pick" onClick={() => setSeed(r)}>
                    {r.poster_path ? <img src={tmdb.img(r.poster_path, 'w92')} alt="" /> : <div className="noimg sm" />}
                    <span>{r.title} <span className="muted">({r.year || '—'}) · {r.media_type === 'movie' ? 'Filme' : 'Série'}</span></span>
                  </button>
                ))}
              </div>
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
              <Grid items={fresh(bySeed.data)} loading={bySeed.loading} render={card} />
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
          {picked.length === 0 ? <p className="muted">Escolha um ou mais temas (combina todos).</p> : <Grid items={fresh(byGenre.data)} loading={byGenre.loading} render={card} />}
        </>
      )}

      {mode === 'roleta' && (
        <div className="roulette">
          <p className="muted">Não conseguem decidir? Sorteio da lista {group ? `de ${group.name}` : 'do grupo'}.</p>
          {watchlist.loading ? <Spinner /> : !watchlist.data?.length ? (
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
