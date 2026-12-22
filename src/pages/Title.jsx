import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api, clearIfAllSeen, ensureTitle, wantToWatch } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { usePaged } from '../lib/paged'
import { STATUS, STATUS_ORDER, fmtMinutes, seasonEnd, seasonsDone } from '../lib/stats'
import { Avatar, Modal, More, Score, Spinner, StatusPill } from '../components/ui'
import Icon from '../components/Icon'
import { TrailerBackdrop } from '../components/Trailer'
import Segmented from '../components/Segmented'
import { FadeImg, Ticker, haptic } from '../lib/motion'

const today = () => new Date().toISOString().slice(0, 10)

export default function Title() {
  const { type, id } = useParams()
  const tmdbId = Number(id)
  const nav = useNavigate()
  const { user, group, members, memberIds, memberById, notify } = useApp()
  const info = useAsync(() => tmdb.details(type, tmdbId), [type, tmdbId])
  const recs = usePaged(`seed:${type}:${tmdbId}`, (p) => tmdb.recommendations(type, tmdbId, p))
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
  const [hoverScore, setHoverScore] = useState(0)
  const [savedFlash, setSavedFlash] = useState(false)
  const [burst, setBurst] = useState(0)
  useEffect(() => {
    setDraft(mine ? { ...mine } : null)
  }, [mine?.updated_at, mine?.status, mine?.episodes_watched]) // eslint-disable-line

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
      // A lista do grupo acompanha a marcação
      if (next.status !== mine?.status) {
        if (next.status === 'quero_ver' && group) await api.addToWatchlist(group.id, type, tmdbId)
        else await clearIfAllSeen(group, type, tmdbId)
        wl.reload()
      }
      groupEntries.reload()
      if (msg) notify(msg)
    } catch (e) {
      notify(e.message)
    }
  }

  const statusMsg = (s) =>
    s === 'quero_ver' && group ? `Em “Quero ver” e na lista de ${group.name}` : `Na sua lista como “${STATUS[s].label}”`

  async function toggleWatchlist() {
    if (!group) return nav('/perfis')
    // Primeira vez neste título: o + também marca "Quero ver"
    if (!inWatchlist && !draft) return save({ status: 'quero_ver' }, statusMsg('quero_ver'))
    try {
      await ensureTitle(type, tmdbId, d)
      if (inWatchlist) {
        await api.removeFromWatchlist(group.id, type, tmdbId)
        // Desfaz o "Quero ver" também, a não ser que haja algo escrito nele
        if (mine?.status === 'quero_ver' && !mine.score && !mine.review && !mine.favorite && !mine.episodes_watched) {
          await api.deleteEntry(type, tmdbId)
          setDraft(null)
          groupEntries.reload()
        }
      } else await api.addToWatchlist(group.id, type, tmdbId)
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

  async function removeMine() {
    try {
      await api.deleteEntry(type, tmdbId)
      // Era só um "Quero ver" meu: sai da lista do grupo, se ninguém mais quer ver
      if (group && mine.status === 'quero_ver' && !others.some((e) => e.status === 'quero_ver')) {
        await api.removeFromWatchlist(group.id, type, tmdbId)
        wl.reload()
      }
      setDraft(null)
      groupEntries.reload()
      notify('Removido da sua lista')
    } catch (e) {
      notify(e.message)
    }
  }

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
          <TrailerBackdrop videoKey={d.trailer?.key} paused={logging} />
          <div className="hero-shade" />
        </div>
        <button className="back round-btn" onClick={() => nav(-1)} aria-label="Voltar"><Icon name="back" /></button>
        <div className="title-hero-body">
          <h1>{d.title}</h1>
          <div className="title-actions">
            <button className="btn white play" onClick={() => { haptic(); setLogging(true) }}><Icon name="play" size={26} /> Assistimos</button>
            <button className={`round-btn morph ${inWatchlist ? 'on' : ''}`} onClick={() => { haptic(); toggleWatchlist() }}
              aria-label={inWatchlist ? 'Tirar da lista do grupo' : 'Adicionar à lista do grupo'} data-tip={inWatchlist ? 'Tirar da lista do grupo' : 'Adicionar à lista do grupo'}>
              <Icon name="plus" className="m-a" />
              <Icon name="check" className="m-b" />
            </button>
            <button className={`round-btn heart-btn ${draft?.favorite ? 'on' : ''}`}
              onClick={() => { const fav = !draft?.favorite; haptic(fav ? 14 : 8); if (fav) setBurst((b) => b + 1); save({ favorite: fav, status: draft?.status || 'assistido' }, fav ? (draft ? 'Adicionado aos favoritos' : 'Nos favoritos e na sua lista como “Assistido”') : 'Removido dos favoritos') }}
              aria-label={draft?.favorite ? 'Tirar dos favoritos' : 'Favoritar'} aria-pressed={!!draft?.favorite} data-tip={draft?.favorite ? 'Tirar dos favoritos' : 'Favoritar'}>
              <span key={burst} className={`heart-wrap ${burst ? 'burst' : ''}`}>
                <Icon name={draft?.favorite ? 'heart' : 'heartOutline'} />
              </span>
            </button>
            <button className="round-btn" onClick={share} aria-label="Compartilhar" data-tip="Compartilhar"><Icon name="share" /></button>
            {d.trailer && <Link className="btn gray trailer" to={`/trailer/${type}/${tmdbId}`}><Icon name="play" size={20} /> Trailer</Link>}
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
          <Segmented className="status-seg" label="Status" value={draft?.status}
            options={STATUS_ORDER.map((s) => [s, STATUS[s].label])}
            onChange={(s) => s !== draft?.status && save({ status: s, ...(s === 'assistido' ? { times_watched: Math.max(1, draft?.times_watched || 0) } : {}), ...(s === 'assistido' && type === 'tv' && d.episodes ? { episodes_watched: d.episodes } : {}) }, statusMsg(s))} />

          {type === 'tv' && d.seasonList.length > 0 && (
            <SeasonProgress seasons={d.seasonList} count={draft?.episodes_watched || 0}
              onChange={(ep) => save({ episodes_watched: ep, status: ep >= d.episodes ? 'assistido' : ep > 0 ? (draft?.status === 'assistido' ? 'assistindo' : draft?.status === 'quero_ver' || !draft ? 'assistindo' : draft.status) : draft?.status || 'quero_ver' })} />
          )}

          {draft && (draft.status === 'assistido' || draft.times_watched > 0) && (
            <div className="stepper">
              <span><Icon name="repeat" size={18} className="muted" /> Vezes que assisti <strong><Ticker value={draft.times_watched || 0} /></strong></span>
              <div>
                <button className="round-btn sm" aria-label="Uma vez a menos" onClick={() => save({ times_watched: Math.max(0, (draft.times_watched || 0) - 1) })}>−</button>
                <button className="round-btn sm" aria-label="Mais uma vez" onClick={() => { haptic(); save({ times_watched: (draft.times_watched || 0) + 1, status: 'assistido' }) }}><Icon name="plus" size={18} /></button>
              </div>
            </div>
          )}

          <label className="label">Minha nota</label>
          <div className={`score-picker ${hoverScore ? 'previewing' : ''}`} role="radiogroup" aria-label="Minha nota" onPointerLeave={(e) => e.pointerType === 'mouse' && setHoverScore(0)}
            onTouchMove={(e) => {
              const t = e.touches[0]
              const el = document.elementFromPoint(t.clientX, t.clientY)?.closest('.score-picker button')
              const n = el ? Number(el.getAttribute('aria-label').replace(/\D/g, '')) : 0
              if (n && n !== hoverScore) { setHoverScore(n); haptic(4) }
            }}
            onTouchEnd={(e) => {
              if (hoverScore) { e.preventDefault(); save({ score: hoverScore, status: draft?.status || 'assistido' }); haptic(10) }
              setHoverScore(0)
            }}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
              const cur = draft?.score || 0
              return (
                <button key={n} role="radio" aria-checked={cur === n} aria-label={`Nota ${n}`}
                  className={`${cur >= n ? 'on' : ''} ${hoverScore >= n ? 'preview' : ''} ${cur === n ? 'picked' : ''}`}
                  style={{ '--i': n - 1 }}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setHoverScore(n)}
                  onClick={() => { haptic(n === 10 ? 18 : 8); save({ score: cur === n ? null : n, status: draft?.status || 'assistido' }) }}>
                  <span key={cur === n ? `p${n}` : n}>{n}</span>
                </button>
              )
            })}
          </div>
          <div className="score-caption" aria-live="polite">
            {hoverScore ? <span className="muted">{hoverScore}/10 · {scoreWord(hoverScore)}</span> : draft?.score ? `${draft.score}/10 · ${scoreWord(draft.score)}` : 'Passe o dedo ou toque para dar nota'}
          </div>
        </div>

        <div className="panel-col">
          <label className="label first" htmlFor="review">Minha avaliação</label>
          <textarea id="review" rows={5} maxLength={4000} placeholder="O que você achou?"
            value={draft?.review || ''} onChange={(e) => setDraft({ ...(draft || { media_type: type, tmdb_id: tmdbId, status: 'assistido', episodes_watched: 0 }), review: e.target.value })} />
          <div className="row-between">
            {mine ? <button className="btn small ghost" onClick={removeMine}>Remover da lista</button> : <span />}
            <button className={`btn small red save-btn ${savedFlash ? 'saved' : ''}`} disabled={!draft}
              onClick={async () => { await save({ review: draft?.review?.trim() || null }); haptic(); setSavedFlash(true); setTimeout(() => setSavedFlash(false), 1600) }}>
              <span className="save-a">Salvar avaliação</span>
              <span className="save-b" aria-hidden={!savedFlash}><Icon name="check" size={18} /> Salva</span>
            </button>
          </div>
        </div>
      </section>

      <Segmented role="tablist" className="tabs" options={tabs} value={currentTab} onChange={setTab} />

      <div className="tab-body" key={currentTab}>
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
            {!recs.loading && !recs.error && !recs.items.length && <p className="muted">Sem sugestões para este título.</p>}
            {recs.items.map((r) => <SimilarCard key={`${r.media_type}${r.tmdb_id}`} item={r} listed={(wl.data || []).some((w) => w.media_type === r.media_type && w.tmdb_id === r.tmdb_id)} />)}
          </div>
        )}
        {currentTab === 'semelhantes' && <More list={recs} />}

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
        <LogSession d={d} type={type} onClose={() => setLogging(false)} onDone={async () => { setLogging(false); sessions.reload(); groupEntries.reload(); await clearIfAllSeen(group, type, tmdbId).catch((e) => notify(e.message)); wl.reload() }} />
      )}
    </div>
  )
}

// Card de "Títulos semelhantes" como o da Netflix: imagem, relevância, ano, botão de adicionar e sinopse
function SimilarCard({ item, listed }) {
  const { user, group, notify } = useApp()
  const [justAdded, setAdded] = useState(false)
  const added = listed || justAdded
  async function add(e) {
    e.preventDefault()
    if (added) return
    if (!group) return notify('Crie ou entre em um grupo primeiro')
    try {
      await wantToWatch(group, user.id, item)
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
        {land && <FadeImg className="land" src={land} alt="" loading="lazy" />}
        {portrait && <FadeImg className="portrait" src={portrait} alt="" loading="lazy" />}
        {!land && !portrait && <div className="noimg">{item.title}</div>}
        <span className="similar-name">{item.title}</span>
      </div>
      <div className="similar-body">
        <div className="similar-meta">
          <div>
            {item.vote_average > 0 && <span className="match">{Math.round(item.vote_average * 10)}% relevante</span>}
            <span className="muted"> {item.year || ''}</span>
          </div>
          <button className={`round-btn sm morph ${added ? 'on' : ''}`} onClick={(e) => { haptic(); add(e) }} aria-label="Adicionar à lista do grupo" data-tip={added ? 'Na lista do grupo' : 'Adicionar à lista do grupo'}>
            <Icon name="plus" size={18} className="m-a" /><Icon name="check" size={18} className="m-b" />
          </button>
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

// Progresso da série por temporada inteira: toca numa temporada para marcar até ela
function SeasonProgress({ seasons, count, onChange }) {
  const done = seasonsDone(seasons, count)
  return (
    <div className="season-progress">
      <div className="row-between">
        <span>Temporadas assistidas <strong><Ticker value={done} /></strong> <span className="muted">de {seasons.length}</span></span>
      </div>
      <div className="season-chips" role="group" aria-label="Temporadas assistidas">
        {seasons.map((s) => {
          const on = s.number <= done
          return (
            <button key={s.number} type="button" className={`season-chip ${on ? 'on' : ''}`} aria-pressed={on}
              title={`${s.name} · ${s.episodes} episódios`}
              onClick={() => { haptic(); onChange(s.number === done ? seasonEnd(seasons, s.number - 1) : seasonEnd(seasons, s.number)) }}>
              T{s.number}
            </button>
          )
        })}
      </div>
      <div className="bar"><i style={{ width: `${(done / seasons.length) * 100}%` }} /></div>
    </div>
  )
}

function LogSession({ d, type, onClose, onDone }) {
  const { user, group, members, memberById, notify } = useApp()
  const [who, setWho] = useState(members.map((m) => m.id))
  const [date, setDate] = useState(today())
  const seasons = d.seasonList || []
  const [picked, setPicked] = useState([]) // números das temporadas
  const [customMin, setCustomMin] = useState(null) // null = calculado
  const [adjust, setAdjust] = useState(false)
  const [busy, setBusy] = useState(false)
  const [myCount, setMyCount] = useState(0)
  useEffect(() => {
    if (type !== 'tv') return
    api.getTitleEntries([user.id], type, d.tmdb_id).then((r) => {
      const c = r[0]?.episodes_watched || 0
      setMyCount(c)
      // sugere a próxima temporada que ainda não viu
      const next = seasons.find((s) => seasonEnd(seasons, s.number) > c)
      if (next) setPicked([next.number])
    }).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const isTv = type === 'tv' && seasons.length > 0
  const episodes = isTv ? seasons.filter((s) => picked.includes(s.number)).reduce((n, s) => n + s.episodes, 0) : 0
  const autoMin = isTv ? episodes * d.runtime : d.runtime
  const minutes = customMin ?? autoMin
  const myDone = isTv ? seasonsDone(seasons, myCount) : 0
  const toggle = (n) => { haptic(4); setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n])) }
  const allPicked = isTv && picked.length === seasons.length

  async function submit(e) {
    e.preventDefault()
    if (!who.length) return notify('Escolha quem assistiu')
    if (isTv && !picked.length) return notify('Escolha a temporada')
    setBusy(true)
    try {
      await ensureTitle(type, d.tmdb_id, d)
      await api.logSession({
        group_id: group?.id || null, media_type: type, tmdb_id: d.tmdb_id, watched_on: date,
        minutes: Math.max(1, Math.round(Number(minutes))), episodes, participants: who,
        progress: isTv ? seasonEnd(seasons, Math.max(...picked)) : null,
      })
      haptic(14)
      notify(who.length > 1 ? 'Sessão juntos registrada' : 'Sessão registrada')
      onDone()
    } catch (err) {
      notify(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`Assistimos ${d.title}`} onClose={onClose}>
      <form className="form log-form" onSubmit={submit}>
        <label className="label first">Quem assistiu?</label>
        <div className="who-pick">
          {members.map((m) => {
            const on = who.includes(m.id)
            return (
              <button type="button" key={m.id} className={`who-opt ${on ? 'on' : ''}`} onClick={() => { haptic(4); setWho(on ? who.filter((x) => x !== m.id) : [...who, m.id]) }}>
                <Avatar p={m} size={44} />
                <span>{m.id === user.id ? 'Eu' : memberById[m.id]?.username}</span>
              </button>
            )
          })}
        </div>
        <p className="muted small center">{who.length > 1 ? 'Conta como tempo juntos' : 'Conta como tempo sozinho(a)'}</p>

        {isTv && (
          <>
            <div className="row-between">
              <label className="label">Quais temporadas?</label>
              <button type="button" className="link small" onClick={() => { haptic(4); setPicked(allPicked ? [] : seasons.map((s) => s.number)) }}>
                {allPicked ? 'Limpar' : 'Série inteira'}
              </button>
            </div>
            <div className="season-chips big">
              {seasons.map((s) => (
                <button type="button" key={s.number} className={`season-chip ${picked.includes(s.number) ? 'on' : ''} ${s.number <= myDone ? 'seen' : ''}`}
                  aria-pressed={picked.includes(s.number)} onClick={() => toggle(s.number)}>
                  <strong>T{s.number}</strong>
                  <span>{s.episodes} ep.</span>
                </button>
              ))}
            </div>
            {myDone > 0 && <p className="muted small">Você já viu até a T{myDone}.</p>}
          </>
        )}

        <div className="log-summary">
          <span>{isTv ? (picked.length ? `${picked.length} ${picked.length === 1 ? 'temporada' : 'temporadas'} · ${episodes} episódios · ` : 'Nenhuma temporada · ') : ''}{fmtMinutes(minutes)}</span>
          <button type="button" className="link small" onClick={() => { if (adjust) setCustomMin(null); setAdjust(!adjust) }}>{adjust ? 'Usar o tempo calculado' : 'Ajustar tempo'}</button>
        </div>
        {adjust && (
          <label>Minutos assistidos
            <input type="number" min="1" max="99999" value={Math.round(minutes)} onChange={(e) => setCustomMin(e.target.value === '' ? 0 : Number(e.target.value))} />
            <span className="muted small">{isTv ? 'Use se as durações dos episódios forem bem diferentes.' : 'Use se pararam no meio ou viram uma versão estendida.'}</span>
          </label>
        )}
        <label>Quando<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></label>
        <button className="btn red block" disabled={busy || (isTv && !picked.length)}>{busy ? 'Salvando…' : 'Registrar'}</button>
      </form>
    </Modal>
  )
}
