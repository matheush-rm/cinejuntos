import { Link } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { fmtMinutes, timeStats } from '../lib/stats'
import { Avatar, Row, TmdbRow } from '../components/ui'
import { TrailerBackdrop } from '../components/Trailer'
import { cardOpen, useShared } from '../lib/youtube'
import Icon from '../components/Icon'

const genre = (type, id) => (p) => tmdb.byGenres(type, [id], p)
// Fileiras fixas do Início, na ordem em que aparecem: [id, título, carregar página, o próprio TMDB já renova?]
const SHELVES = [
  ['movie-popular', 'Filmes populares', (p) => tmdb.popular('movie', p), true],
  ['tv-popular', 'Séries populares', (p) => tmdb.popular('tv', p), true],
  ['br', 'Cinema brasileiro', (p) => tmdb.discover('movie', { with_origin_country: 'BR', 'vote_count.gte': '50' }, p)],
  ['movie-comedy', 'Comédias', genre('movie', 35)],
  ['movie-top', 'Filmes mais bem avaliados', (p) => tmdb.topRated('movie', p)],
  ['movie-action', 'Ação', genre('movie', 28)],
  ['tv-crime', 'Séries policiais', genre('tv', 80)],
  ['movie-romance', 'Romances', genre('movie', 10749)],
  ['movie-horror', 'Terror', genre('movie', 27)],
  ['tv-kr', 'Doramas', (p) => tmdb.discover('tv', { with_origin_country: 'KR', with_genres: '18', 'vote_count.gte': '50' }, p)],
  ['tv-top', 'Séries mais bem avaliadas', (p) => tmdb.topRated('tv', p)],
  ['movie-thriller', 'Suspense', genre('movie', 53)],
  ['movie-scifi', 'Ficção científica', genre('movie', 878)],
  ['tv-comedy', 'Séries de comédia', genre('tv', 35)],
  ['tv-anime', 'Animes', (p) => tmdb.discover('tv', { with_origin_country: 'JP', with_genres: '16' }, p)],
  ['movie-family', 'Para a família', genre('movie', 10751)],
  ['tv-fantasy', 'Séries de fantasia e ficção científica', genre('tv', 10765)],
  ['movie-doc', 'Documentários', genre('movie', 99)],
]

export default function Home() {
  const { user, group, members, memberIds } = useApp()
  const trending = useAsync(() => tmdb.trending(), [])
  const watchlist = useAsync(() => (group ? api.getWatchlist(group.id) : []), [group?.id])
  const entries = useAsync(() => api.getEntries(memberIds), [memberIds.join()])
  const sessions = useAsync(() => api.getSessions(memberIds), [memberIds.join()])

  const mine = (entries.data || []).filter((e) => e.user_id === user.id)
  const watching = mine.filter((e) => e.status === 'assistindo')
  const seenKeys = new Set((entries.data || []).filter((e) => e.status !== 'quero_ver').map((e) => `${e.media_type}:${e.tmdb_id}`))
  // Base de recomendação: um dos 5 títulos com melhor nota do grupo, trocando a cada dia
  const best = [...new Map(
    (entries.data || []).filter((e) => e.score >= 7).sort((a, b) => b.score - a.score).map((e) => [`${e.media_type}:${e.tmdb_id}`, e]),
  ).values()].slice(0, 5)
  const seed = best[new Date().getDate() % Math.max(best.length, 1)]
  const seen = (r) => seenKeys.has(`${r.media_type}:${r.tmdb_id}`)
  const shelf = ([id, title, load, fresh]) => <TmdbRow key={id} id={id} title={title} load={load} daily={!fresh} />

  const heroPool = watchlist.data?.length ? watchlist.data.map((w) => ({ ...w, ...w.titles })) : trending.data?.items || []
  const hero = heroPool[new Date().getDate() % Math.max(heroPool.length, 1)]
  // Espera a lista do grupo para não começar o trailer de um destaque que ainda vai mudar
  const heroInfo = useAsync(() => (hero && !watchlist.loading ? tmdb.details(hero.media_type, hero.tmdb_id) : null), [hero?.media_type, hero?.tmdb_id, watchlist.loading])
  const noTrailer = heroInfo.data && !heroInfo.data.trailer
  const previewing = useShared(cardOpen)
  const t = sessions.data && timeStats(members, sessions.data)

  return (
    <div className="home">
      {hero ? (
        <section className="hero" style={{ backgroundImage: `url(${tmdb.img(hero.backdrop_path, 'w1280')})` }}>
          <TrailerBackdrop videoKey={heroInfo.data?.trailer?.key} paused={previewing} />
          <div className="hero-shade" />
          <div className="hero-body">
            {watchlist.data?.length > 0 && <span className="eyebrow">Na lista de {group.name}</span>}
            <h1>{hero.title}</h1>
            {hero.overview && <p className="hero-text">{hero.overview}</p>}
            <div className="hero-actions">
              {!noTrailer && <Link className="btn white" to={`/trailer/${hero.media_type}/${hero.tmdb_id}`}><Icon name="play" size={26} /> Trailer</Link>}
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
          empty="Nada por aqui ainda. Abra um filme e toque no + ou em “Quero ver”." />
        {seed && (
          <TmdbRow key={`rec-${seed.media_type}-${seed.tmdb_id}`} id={`rec-${seed.media_type}-${seed.tmdb_id}`} title={`Porque vocês curtiram ${seed.titles?.title}`}
            load={(p) => tmdb.recommendations(seed.media_type, seed.tmdb_id, p)} hide={seen} />
        )}
        <TmdbRow id="trending" title="Em alta na semana" load={(p) => tmdb.trending('all', p)} wide />
        {SHELVES.map(shelf)}
        {trending.error && <p className="err pad">Não deu pra falar com o TMDB: {trending.error.message}. Confira a VITE_TMDB_TOKEN.</p>}
      </div>
    </div>
  )
}
