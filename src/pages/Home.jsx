import { Link } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { fmtMinutes, timeStats } from '../lib/stats'
import { Avatar, Row } from '../components/ui'
import Icon from '../components/Icon'

export default function Home() {
  const { user, group, members, memberIds } = useApp()
  const trending = useAsync(() => tmdb.trending(), [])
  const movies = useAsync(() => tmdb.popular('movie'), [])
  const shows = useAsync(() => tmdb.popular('tv'), [])
  const watchlist = useAsync(() => (group ? api.getWatchlist(group.id) : []), [group?.id])
  const entries = useAsync(() => api.getEntries(memberIds), [memberIds.join()])
  const sessions = useAsync(() => api.getSessions(memberIds), [memberIds.join()])

  const mine = (entries.data || []).filter((e) => e.user_id === user.id)
  const watching = mine.filter((e) => e.status === 'assistindo')
  const seenKeys = new Set((entries.data || []).filter((e) => e.status !== 'quero_ver').map((e) => `${e.media_type}:${e.tmdb_id}`))
  // Base de recomendação: o título com melhor nota do grupo
  const seed = [...(entries.data || [])].filter((e) => e.score >= 7).sort((a, b) => b.score - a.score)[0]
  const recs = useAsync(
    () => (seed ? tmdb.recommendations(seed.media_type, seed.tmdb_id) : []),
    [seed?.media_type, seed?.tmdb_id],
  )

  const heroPool = watchlist.data?.length ? watchlist.data.map((w) => ({ ...w, ...w.titles })) : trending.data || []
  const hero = heroPool[new Date().getDate() % Math.max(heroPool.length, 1)]
  const t = sessions.data && timeStats(members, sessions.data)

  return (
    <div className="home">
      {hero ? (
        <section className="hero" style={{ backgroundImage: `url(${tmdb.img(hero.backdrop_path, 'w1280')})` }}>
          <div className="hero-shade" />
          <div className="hero-body">
            {watchlist.data?.length > 0 && <span className="eyebrow">Na lista de {group.name}</span>}
            <h1>{hero.title}</h1>
            {hero.overview && <p className="hero-text">{hero.overview}</p>}
            <div className="hero-actions">
              <Link className="btn white" to={`/t/${hero.media_type}/${hero.tmdb_id}`}><Icon name="play" size={26} /> Assistir</Link>
              <Link className="btn gray" to={`/t/${hero.media_type}/${hero.tmdb_id}`}><Icon name="info" size={26} /> Mais informações</Link>
            </div>
          </div>
        </section>
      ) : (
        <div className="hero skeleton" />
      )}

      {t && members.length >= 2 && (
        <Link to="/grupo" className="together-banner">
          <div className="avatars">{members.slice(0, 4).map((m) => <Avatar key={m.id} p={m} size={34} />)}</div>
          <div>
            <strong>{fmtMinutes(t.groupTogether)}</strong> assistindo juntos
            <div className="muted small">Você sozinho(a): {fmtMinutes(t.per[user.id]?.solo)} · ver estatísticas</div>
          </div>
        </Link>
      )}

      <div className="rows">
        <Row title="Continuar assistindo" items={watching} />
        <Row title={group ? `Lista de ${group.name}` : 'Lista do grupo'} items={watchlist.data} loading={watchlist.loading}
          empty="Nada por aqui ainda. Abra um filme e toque em “+ Lista do grupo”." />
        {seed && <Row title={`Porque vocês curtiram ${seed.titles?.title}`} items={recs.data?.filter((r) => !seenKeys.has(`${r.media_type}:${r.tmdb_id}`))} loading={recs.loading} />}
        <Row title="Em alta na semana" items={trending.data} loading={trending.loading} wide />
        <Row title="Filmes populares" items={movies.data} loading={movies.loading} />
        <Row title="Séries populares" items={shows.data} loading={shows.loading} />
        {trending.error && <p className="err pad">Não deu pra falar com o TMDB: {trending.error.message}. Confira a VITE_TMDB_TOKEN.</p>}
      </div>
    </div>
  )
}
