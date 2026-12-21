import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api, ensureTitle } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { STATUS, STATUS_ORDER, fmtMinutes } from '../lib/stats'
import { Avatar, Modal, Row, Score, Spinner, StatusPill } from '../components/ui'

const today = () => new Date().toISOString().slice(0, 10)

export default function Title() {
  const { type, id } = useParams()
  const tmdbId = Number(id)
  const nav = useNavigate()
  const { user, group, members, memberIds, memberById, notify } = useApp()
  const info = useAsync(() => tmdb.details(type, tmdbId), [type, tmdbId])
  const recs = useAsync(() => tmdb.recommendations(type, tmdbId), [type, tmdbId])
  const groupEntries = useAsync(() => api.getTitleEntries(memberIds, type, tmdbId), [type, tmdbId, memberIds.join()])
  const sessions = useAsync(
    () => api.getSessions(memberIds).then((s) => s.filter((x) => x.media_type === type && x.tmdb_id === tmdbId)),
    [type, tmdbId, memberIds.join()],
  )
  const wl = useAsync(() => (group ? api.getWatchlist(group.id) : []), [group?.id])
  const inWatchlist = (wl.data || []).some((w) => w.media_type === type && w.tmdb_id === tmdbId)

  const mine = (groupEntries.data || []).find((e) => e.user_id === user.id)
  const [draft, setDraft] = useState(null)
  const [logging, setLogging] = useState(false)
  useEffect(() => {
    setDraft(mine ? { ...mine } : null)
  }, [mine?.updated_at, mine?.status, mine?.episodes_watched]) // eslint-disable-line

  // Chaves: no Chrome novo scrollTo devolve uma Promise, e o React trataria isso como função de limpeza
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [type, tmdbId])

  const d = info.data
  if (info.error) return <p className="page err">Erro ao carregar: {info.error.message}</p>
  if (!d) return <div className="page center"><Spinner /></div>

  async function save(patch, msg) {
    try {
      await ensureTitle(type, tmdbId, d)
      const base = draft || { media_type: type, tmdb_id: tmdbId, status: 'quero_ver', episodes_watched: 0, times_watched: 0, favorite: false }
      const next = { ...base, ...patch }
      const { user_id: _u, titles: _t, updated_at: _a, ...row } = next
      await api.saveEntry(row)
      setDraft(next)
      groupEntries.reload()
      if (msg) notify(msg)
    } catch (e) {
      notify(e.message)
    }
  }

  async function toggleWatchlist() {
    if (!group) return nav('/perfis')
    try {
      await ensureTitle(type, tmdbId, d)
      if (inWatchlist) await api.removeFromWatchlist(group.id, type, tmdbId)
      else await api.addToWatchlist(group.id, type, tmdbId)
      wl.reload()
      notify(inWatchlist ? 'Removido da lista do grupo' : `Adicionado à lista de ${group.name}`)
    } catch (e) {
      notify(e.message)
    }
  }

  const others = (groupEntries.data || []).filter((e) => e.user_id !== user.id)
  const scores = (groupEntries.data || []).map((e) => e.score).filter(Boolean)
  const groupAvg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null
  const totalMin = (sessions.data || []).reduce((a, s) => a + s.minutes, 0)

  return (
    <div className="title-page">
      <section className="title-hero" style={{ backgroundImage: `url(${tmdb.img(d.backdrop_path, 'w1280')})` }}>
        <button className="back icon-btn" onClick={() => nav(-1)} aria-label="Voltar">←</button>
        <div className="hero-shade" />
      </section>
      <div className="title-body">
        <div className="title-head">
          {d.poster_path && <img className="title-poster" src={tmdb.img(d.poster_path)} alt="" />}
          <div>
            <h1>{d.title}</h1>
            <div className="meta">
              <span className="match">{Math.round((d.vote_average || 0) * 10)}% TMDB</span>
              <span>{d.year}</span>
              <span className="tag">{type === 'movie' ? 'Filme' : 'Série'}</span>
              <span>{type === 'movie' ? fmtMinutes(d.runtime) : `${d.seasons} temp. · ${d.episodes || '?'} ep.`}</span>
            </div>
            <div className="genres">{d.genres.join(' • ')}</div>
          </div>
        </div>

        <div className="actions">
          <button className="btn white" onClick={() => setLogging(true)}>▶ Registrar que assistimos</button>
          <button className={`btn gray ${inWatchlist ? 'on' : ''}`} onClick={toggleWatchlist}>
            {inWatchlist ? '✓ Na lista do grupo' : '+ Lista do grupo'}
          </button>
          {d.trailer && <a className="btn gray" href={d.trailer} target="_blank" rel="noreferrer">Trailer</a>}
        </div>

        {d.tagline && <p className="tagline">“{d.tagline}”</p>}
        <p className="overview">{d.overview || 'Sem sinopse em português.'}</p>
        {d.providers.length > 0 && (
          <div className="providers">
            <span className="muted small">Onde assistir:</span>
            {d.providers.map((p) => <img key={p.name} src={tmdb.img(p.logo, 'w92')} alt={p.name} title={p.name} />)}
          </div>
        )}
        {d.cast.length > 0 && <p className="muted small">Elenco: {d.cast.slice(0, 6).map((c) => c.name).join(', ')}</p>}

        {/* Minha avaliação */}
        <section className="card my-entry">
          <h3>Minha lista</h3>
          <div className="chips wrap">
            {STATUS_ORDER.map((s) => (
              <button key={s} className={`chip ${draft?.status === s ? 'on' : ''}`} style={{ '--c': STATUS[s].color }}
                onClick={() => save({ status: s, ...(s === 'assistido' ? { times_watched: Math.max(1, draft?.times_watched || 0) } : {}), ...(s === 'assistido' && type === 'tv' && d.episodes ? { episodes_watched: d.episodes } : {}) }, `Marcado como ${STATUS[s].label.toLowerCase()}`)}>
                {STATUS[s].label}
              </button>
            ))}
          </div>

          {type === 'tv' && draft && (
            <div className="progress-row">
              <span>Episódios: <strong>{draft.episodes_watched || 0}</strong>{d.episodes ? ` / ${d.episodes}` : ''}</span>
              <div>
                <button className="btn small gray" onClick={() => save({ episodes_watched: Math.max(0, (draft.episodes_watched || 0) - 1) })}>−</button>
                <button className="btn small gray" onClick={() => {
                  const ep = (draft.episodes_watched || 0) + 1
                  save({ episodes_watched: ep, status: d.episodes && ep >= d.episodes ? 'assistido' : draft.status === 'quero_ver' ? 'assistindo' : draft.status })
                }}>+1</button>
              </div>
              {d.episodes > 0 && <div className="bar"><i style={{ width: `${Math.min(100, ((draft.episodes_watched || 0) / d.episodes) * 100)}%` }} /></div>}
            </div>
          )}

          {draft && (draft.status === 'assistido' || draft.times_watched > 0) && (
            <div className="progress-row">
              <span>Vezes que assisti: <strong>{draft.times_watched || 0}</strong>{draft.times_watched > 1 ? ' 🔁' : ''}</span>
              <div>
                <button className="btn small gray" aria-label="Uma vez a menos" onClick={() => save({ times_watched: Math.max(0, (draft.times_watched || 0) - 1) })}>−</button>
                <button className="btn small gray" aria-label="Mais uma vez" onClick={() => save({ times_watched: (draft.times_watched || 0) + 1, status: 'assistido' }, 'Mais uma vez! 🔁')}>+1</button>
              </div>
            </div>
          )}

          <label className="label">Minha nota</label>
          <div className="score-picker">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={draft?.score >= n ? 'on' : ''} onClick={() => save({ score: draft?.score === n ? null : n, status: draft?.status || 'assistido' })} aria-label={`Nota ${n}`}>
                {n}
              </button>
            ))}
          </div>
          <div className="score-caption">{draft?.score ? `${draft.score}/10 · ${scoreWord(draft.score)}` : 'Toque para dar nota'}</div>

          <label className="label" htmlFor="review">Minha avaliação</label>
          <textarea id="review" rows={3} maxLength={4000} placeholder="O que você achou? (sem spoilers… ou com 😅)"
            value={draft?.review || ''} onChange={(e) => setDraft({ ...(draft || { media_type: type, tmdb_id: tmdbId, status: 'assistido', episodes_watched: 0 }), review: e.target.value })} />
          <div className="row-between">
            <button className={`btn small ghost ${draft?.favorite ? 'fav' : ''}`} onClick={() => save({ favorite: !draft?.favorite })}>
              {draft?.favorite ? '♥ Favorito' : '♡ Favoritar'}
            </button>
            <div>
              {mine && <button className="btn small ghost" onClick={async () => { await api.deleteEntry(type, tmdbId); setDraft(null); groupEntries.reload(); notify('Removido da sua lista') }}>Remover</button>}
              <button className="btn small red" onClick={() => save({ review: draft?.review?.trim() || null }, 'Avaliação salva')}>Salvar avaliação</button>
            </div>
          </div>
        </section>

        {/* O que o grupo achou */}
        {members.length > 1 && (
          <section className="card">
            <div className="row-between">
              <h3>{members.length === 2 ? 'O que vocês acharam' : 'O que o grupo achou'}</h3>
              {groupAvg && <span className="group-avg">Média <Score value={groupAvg} size="lg" /></span>}
            </div>
            {others.length === 0 && <p className="muted">Ninguém mais marcou esse título ainda.</p>}
            {others.map((e) => (
              <div key={e.user_id} className="review">
                <Avatar p={memberById[e.user_id]} size={36} />
                <div className="review-body">
                  <div className="review-top">
                    <strong>{memberById[e.user_id]?.username}</strong>
                    <StatusPill s={e.status} />
                    <Score value={e.score} />
                    {e.favorite && <span className="fav">♥</span>}
                  </div>
                  {e.media_type === 'tv' && e.episodes_watched > 0 && <div className="muted small">{e.episodes_watched} episódios</div>}
                  {e.times_watched > 1 && <div className="muted small">viu {e.times_watched} vezes 🔁</div>}
                  {e.review && <p>{e.review}</p>}
                </div>
              </div>
            ))}
            {draft?.score && others.some((e) => e.score) && <Verdict mine={draft.score} others={others} memberById={memberById} />}
          </section>
        )}

        {sessions.data?.length > 0 && (
          <section className="card">
            <h3>Sessões · {fmtMinutes(totalMin)}</h3>
            {sessions.data.map((s) => (
              <div key={s.id} className="session">
                <div className="avatars">{s.participants.map((p) => <Avatar key={p} p={memberById[p]} size={26} />)}</div>
                <span>{new Date(s.watched_on + 'T12:00').toLocaleDateString('pt-BR')}</span>
                <span className="muted">{fmtMinutes(s.minutes)}{s.episodes ? ` · ${s.episodes} ep.` : ''}</span>
                {s.created_by === user.id && (
                  <button className="icon-btn" aria-label="Apagar sessão" onClick={async () => { await api.deleteSession(s.id); sessions.reload() }}>🗑</button>
                )}
              </div>
            ))}
          </section>
        )}
      </div>

      <Row title="Se gostaram, vejam também" items={recs.data} loading={recs.loading} />

      {logging && (
        <LogSession d={d} type={type} onClose={() => setLogging(false)} onDone={() => { setLogging(false); sessions.reload(); groupEntries.reload() }} />
      )}
    </div>
  )
}

function Verdict({ mine, others, memberById }) {
  const o = others.filter((e) => e.score)
  const diff = Math.max(...o.map((e) => Math.abs(e.score - mine)))
  const who = o.find((e) => Math.abs(e.score - mine) === diff)
  if (diff === 0) return <p className="verdict">🤝 Vocês deram a mesma nota!</p>
  if (diff <= 1) return <p className="verdict">😌 Praticamente concordam.</p>
  return <p className="verdict">🔥 Treta: {diff} pontos de diferença com {memberById[who.user_id]?.username}.</p>
}

function scoreWord(n) {
  return ['', 'Horrível', 'Muito ruim', 'Ruim', 'Fraco', 'Ok', 'Bom', 'Muito bom', 'Ótimo', 'Incrível', 'Obra-prima'][n]
}

function LogSession({ d, type, onClose, onDone }) {
  const { user, group, members, notify } = useApp()
  const [who, setWho] = useState(members.map((m) => m.id))
  const [date, setDate] = useState(today())
  const [episodes, setEpisodes] = useState(type === 'tv' ? 1 : 0)
  const [minutes, setMinutes] = useState(type === 'movie' ? d.runtime : d.runtime)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (type === 'tv') setMinutes((episodes || 0) * d.runtime)
  }, [episodes, type, d.runtime])

  async function submit(e) {
    e.preventDefault()
    if (!who.length) return notify('Escolha quem assistiu')
    setBusy(true)
    try {
      await ensureTitle(type, d.tmdb_id, d)
      await api.logSession({
        group_id: group?.id || null, media_type: type, tmdb_id: d.tmdb_id, watched_on: date,
        minutes: Number(minutes), episodes: type === 'tv' ? Number(episodes) : 0, participants: who,
      })
      notify(who.length > 1 ? 'Sessão juntos registrada 🍿' : 'Sessão registrada')
      onDone()
    } catch (err) {
      notify(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Registrar sessão" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="label">Quem assistiu?</label>
        <div className="who-pick">
          {members.map((m) => {
            const on = who.includes(m.id)
            return (
              <button type="button" key={m.id} className={`who-opt ${on ? 'on' : ''}`} onClick={() => setWho(on ? who.filter((x) => x !== m.id) : [...who, m.id])}>
                <Avatar p={m} size={44} />
                <span>{m.id === user.id ? 'Eu' : m.username}</span>
              </button>
            )
          })}
        </div>
        <p className="muted small center">{who.length > 1 ? '👫 Conta como tempo juntos' : '🧍 Conta como tempo sozinho(a)'}</p>
        <div className="two">
          <label>Data<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></label>
          {type === 'tv' && <label>Episódios<input type="number" min="1" max="500" value={episodes} onChange={(e) => setEpisodes(e.target.value)} required /></label>}
          <label>Minutos<input type="number" min="1" max="99999" value={minutes} onChange={(e) => setMinutes(e.target.value)} required /></label>
        </div>
        <button className="btn red block" disabled={busy}>{busy ? 'Salvando…' : 'Registrar'}</button>
        <p className="muted small">Isso também atualiza a lista de cada pessoa (filme → assistido e +1 vez, série → soma episódios).</p>
      </form>
    </Modal>
  )
}
