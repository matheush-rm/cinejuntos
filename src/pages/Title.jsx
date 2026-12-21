import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api, ensureTitle } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { STATUS, STATUS_ORDER, fmtMinutes } from '../lib/stats'
import { Avatar, Modal, Score, Spinner, StatusPill } from '../components/ui'
import Icon from '../components/Icon'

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
  const [tab, setTab] = useState(null)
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
      if (next.status === 'assistido' && base.status !== 'assistido' && !next.times_watched) next.times_watched = 1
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
  const tabs = [
    members.length > 1 && ['grupo', members.length === 2 ? 'O que vocês acharam' : 'O que o grupo achou'],
    ['semelhantes', 'Títulos semelhantes'],
    ['sessoes', `Sessões${sessions.data?.length ? ` (${sessions.data.length})` : ''}`],
  ].filter(Boolean)
  const currentTab = tabs.some(([k]) => k === tab) ? tab : tabs[0][0]
  const duration = type === 'movie' ? fmtMinutes(d.runtime) : `${d.seasons} ${d.seasons === 1 ? 'temporada' : 'temporadas'}`

  async function share() {
    const url = location.href
    if (navigator.share) navigator.share({ title: d.title, url }).catch(() => {})
    else {
      await navigator.clipboard?.writeText(url)
      notify('Link copiado')
    }
  }

  return (
    <div className="title-page">
      <section className="title-hero">
        <div className="title-hero-img" style={{ backgroundImage: d.backdrop_path ? `url(${tmdb.img(d.backdrop_path, 'original')})` : undefined }}>
          <div className="hero-shade" />
        </div>
        <button className="back round-btn" onClick={() => nav(-1)} aria-label="Voltar"><Icon name="back" /></button>
        <div className="title-hero-body">
          <h1>{d.title}</h1>
          <div className="title-actions">
            <button className="btn white play" onClick={() => setLogging(true)}><Icon name="play" size={26} /> Assistimos</button>
            <button className={`round-btn ${inWatchlist ? 'on' : ''}`} onClick={toggleWatchlist}
              aria-label={inWatchlist ? 'Tirar da lista do grupo' : 'Adicionar à lista do grupo'} title={inWatchlist ? 'Na lista do grupo' : 'Lista do grupo'}>
              <Icon name={inWatchlist ? 'check' : 'plus'} />
            </button>
            <button className={`round-btn ${draft?.favorite ? 'on' : ''}`} onClick={() => save({ favorite: !draft?.favorite }, draft?.favorite ? 'Removido dos favoritos' : 'Adicionado aos favoritos')}
              aria-label="Favoritar" title="Favorito">
              <Icon name={draft?.favorite ? 'heart' : 'heartOutline'} />
            </button>
            <button className="round-btn" onClick={share} aria-label="Compartilhar" title="Compartilhar"><Icon name="share" /></button>
            {d.trailer && <a className="btn gray trailer" href={d.trailer} target="_blank" rel="noreferrer">Trailer</a>}
          </div>
        </div>
      </section>

      <div className="title-details">
        <div className="details-main">
          <div className="meta">
            {d.vote_average > 0 && <span className="match">{Math.round(d.vote_average * 10)}% relevante</span>}
            <span>{d.year}</span>
            <span className="tag">{type === 'movie' ? 'Filme' : 'Série'}</span>
            <span>{duration}</span>
            {groupAvg && <span className="group-score"><Icon name="star" size={14} /> {groupAvg.toFixed(1)} no grupo</span>}
          </div>
          {d.tagline && <p className="tagline">{d.tagline}</p>}
          <p className="overview">{d.overview || 'Sem sinopse em português.'}</p>
        </div>
        <div className="details-side">
          {d.cast.length > 0 && <p><span className="muted">Elenco:</span> {d.cast.slice(0, 5).map((c) => c.name).join(', ')}</p>}
          <p><span className="muted">Gêneros:</span> {d.genres.join(', ') || '—'}</p>
          {type === 'tv' && d.episodes && <p><span className="muted">Episódios:</span> {d.episodes}</p>}
          {d.providers.length > 0 && (
            <div className="providers">
              <span className="muted">Onde assistir:</span>
              {d.providers.map((p) => <img key={p.name} src={tmdb.img(p.logo, 'w92')} alt={p.name} title={p.name} />)}
            </div>
          )}
        </div>
      </div>

      {/* Minha avaliação */}
      <section className="panel my-entry">
        <div className="panel-col">
          <h3>Minha lista</h3>
          <div className="status-seg" role="radiogroup" aria-label="Status">
            {STATUS_ORDER.map((s) => (
              <button key={s} role="radio" aria-checked={draft?.status === s} className={draft?.status === s ? 'on' : ''} style={{ '--c': STATUS[s].color }}
                onClick={() => save({ status: s, ...(s === 'assistido' ? { times_watched: Math.max(1, draft?.times_watched || 0) } : {}), ...(s === 'assistido' && type === 'tv' && d.episodes ? { episodes_watched: d.episodes } : {}) }, `Marcado como ${STATUS[s].label.toLowerCase()}`)}>
                {STATUS[s].label}
              </button>
            ))}
          </div>

          {type === 'tv' && draft && (
            <div className="stepper">
              <span>Episódios <strong>{draft.episodes_watched || 0}</strong>{d.episodes ? <span className="muted"> de {d.episodes}</span> : ''}</span>
              <div>
                <button className="round-btn sm" aria-label="Um episódio a menos" onClick={() => save({ episodes_watched: Math.max(0, (draft.episodes_watched || 0) - 1) })}>−</button>
                <button className="round-btn sm" aria-label="Mais um episódio" onClick={() => {
                  const ep = (draft.episodes_watched || 0) + 1
                  save({ episodes_watched: ep, status: d.episodes && ep >= d.episodes ? 'assistido' : draft.status === 'quero_ver' ? 'assistindo' : draft.status })
                }}><Icon name="plus" size={18} /></button>
              </div>
              {d.episodes > 0 && <div className="bar"><i style={{ width: `${Math.min(100, ((draft.episodes_watched || 0) / d.episodes) * 100)}%` }} /></div>}
            </div>
          )}

          {draft && (draft.status === 'assistido' || draft.times_watched > 0) && (
            <div className="stepper">
              <span><Icon name="repeat" size={18} className="muted" /> Vezes que assisti <strong>{draft.times_watched || 0}</strong></span>
              <div>
                <button className="round-btn sm" aria-label="Uma vez a menos" onClick={() => save({ times_watched: Math.max(0, (draft.times_watched || 0) - 1) })}>−</button>
                <button className="round-btn sm" aria-label="Mais uma vez" onClick={() => save({ times_watched: (draft.times_watched || 0) + 1, status: 'assistido' }, 'Mais uma vez registrada')}><Icon name="plus" size={18} /></button>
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
        </div>

        <div className="panel-col">
          <label className="label first" htmlFor="review">Minha avaliação</label>
          <textarea id="review" rows={5} maxLength={4000} placeholder="O que você achou?"
            value={draft?.review || ''} onChange={(e) => setDraft({ ...(draft || { media_type: type, tmdb_id: tmdbId, status: 'assistido', episodes_watched: 0 }), review: e.target.value })} />
          <div className="row-between">
            {mine ? <button className="btn small ghost" onClick={async () => { await api.deleteEntry(type, tmdbId); setDraft(null); groupEntries.reload(); notify('Removido da sua lista') }}>Remover da lista</button> : <span />}
            <button className="btn small red" onClick={() => save({ review: draft?.review?.trim() || null }, 'Avaliação salva')}>Salvar avaliação</button>
          </div>
        </div>
      </section>

      <nav className="tabs" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={currentTab === k} className={currentTab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>

      <div className="tab-body">
        {currentTab === 'grupo' && (
          <>
            {others.length === 0 && <p className="muted">Ninguém mais marcou esse título ainda.</p>}
            <div className="reviews">
              {others.map((e) => (
                <div key={e.user_id} className="review">
                  <Avatar p={memberById[e.user_id]} size={40} />
                  <div className="review-body">
                    <div className="review-top">
                      <strong>{memberById[e.user_id]?.username}</strong>
                      <Score value={e.score} />
                      {e.favorite && <Icon name="heart" size={16} className="fav" />}
                    </div>
                    <div className="review-meta">
                      <StatusPill s={e.status} />
                      {e.media_type === 'tv' && e.episodes_watched > 0 && <span>{e.episodes_watched} episódios</span>}
                      {e.times_watched > 1 && <span>viu {e.times_watched} vezes</span>}
                    </div>
                    {e.review && <p>{e.review}</p>}
                  </div>
                </div>
              ))}
            </div>
            {draft?.score && others.some((e) => e.score) && <Verdict mine={draft.score} others={others} memberById={memberById} />}
          </>
        )}

        {currentTab === 'semelhantes' && (
          <div className="similar-grid">
            {recs.loading && Array.from({ length: 6 }, (_, i) => <div key={i} className="similar skeleton" />)}
            {!recs.loading && !recs.data?.length && <p className="muted">Sem sugestões para este título.</p>}
            {(recs.data || []).slice(0, 12).map((r) => <SimilarCard key={`${r.media_type}${r.tmdb_id}`} item={r} />)}
          </div>
        )}

        {currentTab === 'sessoes' && (
          <>
            {!sessions.data?.length && <p className="muted">Nenhuma sessão registrada. Toque em “Assistimos” quando assistirem.</p>}
            {sessions.data?.length > 0 && <p className="muted small">Total: {fmtMinutes(totalMin)}</p>}
            {(sessions.data || []).map((s) => (
              <div key={s.id} className="session">
                <div className="avatars">{s.participants.map((p) => <Avatar key={p} p={memberById[p]} size={26} />)}</div>
                <span>{new Date(s.watched_on + 'T12:00').toLocaleDateString('pt-BR')}</span>
                <span className="muted">{fmtMinutes(s.minutes)}{s.episodes ? ` · ${s.episodes} ep.` : ''}</span>
                {s.created_by === user.id && (
                  <button className="icon-btn" aria-label="Apagar sessão" title="Apagar sessão" onClick={async () => { await api.deleteSession(s.id); sessions.reload(); groupEntries.reload() }}><Icon name="trash" size={18} /></button>
                )}
              </div>
            ))}
          </>
        )}
      </div>

      {logging && (
        <LogSession d={d} type={type} onClose={() => setLogging(false)} onDone={() => { setLogging(false); sessions.reload(); groupEntries.reload() }} />
      )}
    </div>
  )
}

// Card de "Títulos semelhantes" como o da Netflix: imagem, relevância, ano, botão de adicionar e sinopse
function SimilarCard({ item }) {
  const { group, notify } = useApp()
  const [added, setAdded] = useState(false)
  async function add(e) {
    e.preventDefault()
    if (!group) return notify('Crie ou entre em um grupo primeiro')
    try {
      await ensureTitle(item.media_type, item.tmdb_id)
      await api.addToWatchlist(group.id, item.media_type, item.tmdb_id)
      setAdded(true)
      notify(`Adicionado à lista de ${group.name}`)
    } catch (err) {
      notify(err.message)
    }
  }
  const land = tmdb.img(item.backdrop_path, 'w500')
  const portrait = tmdb.img(item.poster_path)
  return (
    <Link to={`/t/${item.media_type}/${item.tmdb_id}`} className="similar">
      <div className="similar-img">
        {land && <img className="land" src={land} alt="" loading="lazy" />}
        {portrait && <img className="portrait" src={portrait} alt="" loading="lazy" />}
        {!land && !portrait && <div className="noimg">{item.title}</div>}
        <span className="similar-name">{item.title}</span>
      </div>
      <div className="similar-body">
        <div className="similar-meta">
          <div>
            {item.vote_average > 0 && <span className="match">{Math.round(item.vote_average * 10)}% relevante</span>}
            <span className="muted"> {item.year || ''}</span>
          </div>
          <button className={`round-btn sm ${added ? 'on' : ''}`} onClick={add} aria-label="Adicionar à lista do grupo"><Icon name={added ? 'check' : 'plus'} size={18} /></button>
        </div>
        <p>{item.overview}</p>
      </div>
    </Link>
  )
}

function Verdict({ mine, others, memberById }) {
  const o = others.filter((e) => e.score)
  const diff = Math.max(...o.map((e) => Math.abs(e.score - mine)))
  const who = o.find((e) => Math.abs(e.score - mine) === diff)
  if (diff === 0) return <p className="verdict">Vocês deram a mesma nota.</p>
  if (diff <= 1) return <p className="verdict">Praticamente concordam.</p>
  return <p className="verdict">{diff} pontos de diferença entre você e {memberById[who.user_id]?.username}.</p>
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
      notify(who.length > 1 ? 'Sessão juntos registrada' : 'Sessão registrada')
      onDone()
    } catch (err) {
      notify(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`Assistimos ${d.title}`} onClose={onClose}>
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
        <p className="muted small center">{who.length > 1 ? 'Conta como tempo juntos' : 'Conta como tempo sozinho(a)'}</p>
        <div className="two">
          <label>Data<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></label>
          {type === 'tv' && <label>Episódios<input type="number" min="1" max="500" value={episodes} onChange={(e) => setEpisodes(e.target.value)} required /></label>}
          <label>Minutos<input type="number" min="1" max="99999" value={minutes} onChange={(e) => setMinutes(e.target.value)} required /></label>
        </div>
        <button className="btn red block" disabled={busy}>{busy ? 'Salvando…' : 'Registrar'}</button>
        <p className="muted small">Isso também atualiza a lista de cada pessoa (filme: assistido e mais uma vez; série: soma os episódios).</p>
      </form>
    </Modal>
  )
}
