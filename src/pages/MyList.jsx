import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { img } from '../lib/tmdb'
import { useApp, useAsync } from '../lib/store'
import { STATUS, STATUS_ORDER, fmtMinutes, listSummary } from '../lib/stats'
import { Avatar, Score, Spinner, StatusPill } from '../components/ui'
import Icon from '../components/Icon'

// Lista estilo MyAnimeList: por pessoa, por status, com notas e progresso
export default function MyList() {
  const { user, members, memberById, memberIds } = useApp()
  const [params, setParams] = useSearchParams()
  const who = memberById[params.get('u')] ? params.get('u') : user.id
  const [status, setStatus] = useState('todos')
  const [kind, setKind] = useState('all')
  const [sort, setSort] = useState('recent')
  const all = useAsync(() => api.getEntries(memberIds), [memberIds.join()])

  const entries = (all.data || []).filter((e) => e.user_id === who)
  const sum = listSummary(entries)
  const mineByKey = Object.fromEntries((all.data || []).filter((e) => e.user_id === user.id).map((e) => [`${e.media_type}:${e.tmdb_id}`, e]))
  let shown = entries.filter((e) => (status === 'todos' || e.status === status) && (kind === 'all' || e.media_type === kind))
  shown = [...shown].sort((a, b) =>
    sort === 'score' ? (b.score || 0) - (a.score || 0) : sort === 'times' ? (b.times_watched || 0) - (a.times_watched || 0) : sort === 'title' ? (a.titles?.title || '').localeCompare(b.titles?.title || '') : 0,
  )

  return (
    <div className="page">
      {members.length > 1 && (
        <div className="member-tabs">
          {members.map((m) => (
            <button key={m.id} className={who === m.id ? 'on' : ''} onClick={() => setParams(m.id === user.id ? {} : { u: m.id })}>
              <Avatar p={m} size={40} ring={who === m.id} />
              <span>{m.id === user.id ? 'Eu' : m.username}</span>
            </button>
          ))}
        </div>
      )}
      <div className="row-between">
        <h1 className="section-title">{who === user.id ? 'Minha lista' : `Lista de ${memberById[who].username}`}</h1>
        <Link to="/importar" className="btn small gray"><Icon name="upload" size={18} /> Importar lista</Link>
      </div>

      <div className="summary">
        <div><strong>{sum.total}</strong><span>títulos</span></div>
        <div><strong>{sum.mean ? sum.mean.toFixed(2) : '–'}</strong><span>nota média</span></div>
        <div><strong>{fmtMinutes(sum.minutes)}</strong><span>assistidos</span></div>
      </div>
      <div className="status-bar">
        {STATUS_ORDER.map((s) => sum.counts[s] > 0 && <i key={s} style={{ flex: sum.counts[s], background: STATUS[s].color }} title={STATUS[s].label} />)}
      </div>

      <div className="chips scroll">
        <button className={`chip ${status === 'todos' ? 'on' : ''}`} onClick={() => setStatus('todos')}>Todos {sum.total}</button>
        {STATUS_ORDER.map((s) => (
          <button key={s} className={`chip ${status === s ? 'on' : ''}`} style={{ '--c': STATUS[s].color }} onClick={() => setStatus(s)}>
            {STATUS[s].label} {sum.counts[s]}
          </button>
        ))}
      </div>
      <div className="row-between filters">
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo">
          <option value="all">Filmes e séries</option><option value="movie">Filmes</option><option value="tv">Séries</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar">
          <option value="recent">Mais recentes</option><option value="score">Maior nota</option><option value="times">Mais vezes</option><option value="title">A–Z</option>
        </select>
      </div>

      {all.loading ? <Spinner /> : shown.length === 0 ? (
        <p className="muted pad">Nada aqui. <Link to="/buscar" className="link">Busque um filme</Link> para começar.</p>
      ) : (
        <ul className="list">
          {shown.map((e) => {
            const t = e.titles || {}
            const mineE = mineByKey[`${e.media_type}:${e.tmdb_id}`]
            return (
              <li key={`${e.media_type}${e.tmdb_id}`}>
                <Link to={`/t/${e.media_type}/${e.tmdb_id}`} className="list-item">
                  {t.poster_path ? <img src={img(t.poster_path, 'w154')} alt="" /> : <div className="noimg sm" />}
                  <div className="list-info">
                    <strong>{t.title}{e.favorite && <Icon name="heart" size={15} className="fav inline" />}</strong>
                    <div className="muted small">{e.media_type === 'movie' ? 'Filme' : 'Série'} · {t.year} · {(t.genres || []).slice(0, 2).join(', ')}</div>
                    <div className="list-meta">
                      <StatusPill s={e.status} />
                      {e.media_type === 'tv' && <span className="small">{e.episodes_watched}/{t.episodes || '?'} ep.</span>}
                      {e.times_watched > 1 && <span className="small rewatch"><Icon name="repeat" size={14} /> {e.times_watched}x</span>}
                      {who !== user.id && mineE?.score && <span className="small muted">sua nota: {mineE.score}</span>}
                    </div>
                    {e.review && <p className="list-review">“{e.review}”</p>}
                  </div>
                  <Score value={e.score} size="lg" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
