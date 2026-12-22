import { TMDB_TOKEN } from './config'

const BASE = 'https://api.themoviedb.org/3'
export const img = (path, size = 'w342') => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null)
export const hasTmdb = () => Boolean(TMDB_TOKEN)

const cache = new Map()
function get(path, params = {}) {
  const v4 = TMDB_TOKEN.startsWith('eyJ') // token de leitura (v4) ou chave v3
  const q = new URLSearchParams({ language: 'pt-BR', ...params })
  if (!v4) q.set('api_key', TMDB_TOKEN)
  const url = `${BASE}${path}?${q}`
  if (cache.has(url)) return cache.get(url)
  const p = fetch(url, { headers: v4 ? { Authorization: `Bearer ${TMDB_TOKEN}` } : {} }).then(async (r) => {
    if (!r.ok) throw new Error(`TMDB respondeu ${r.status}`)
    return r.json()
  })
  cache.set(url, p)
  p.catch(() => cache.delete(url))
  return p
}

export function normalize(item, type) {
  const media_type = item.media_type || type
  const date = item.release_date || item.first_air_date || ''
  return {
    media_type,
    tmdb_id: item.id,
    title: item.title || item.name,
    poster_path: item.poster_path,
    backdrop_path: item.backdrop_path,
    overview: item.overview,
    year: date ? Number(date.slice(0, 4)) : null,
    vote_average: item.vote_average,
    genre_ids: item.genre_ids || (item.genres || []).map((g) => g.id),
  }
}

const list = (data, type) =>
  (data.results || []).filter((r) => (r.media_type || type) !== 'person').map((r) => normalize(r, type))

// Listas em páginas de 20 títulos (o TMDB aceita até a página 500)
const paged = (data, type) => ({ items: list(data, type), more: data.page < Math.min(data.total_pages, 500) })

export const trending = (type = 'all', page = 1) => get(`/trending/${type}/week`, { page }).then((d) => paged(d, type))
export const popular = (type, page = 1) => get(`/${type}/popular`, { page }).then((d) => paged(d, type))
export const topRated = (type, page = 1) => get(`/${type}/top_rated`, { page }).then((d) => paged(d, type))
export const search = (query, type = 'all', page = 1) =>
  get(`/search/${type === 'all' ? 'multi' : type}`, { query, include_adult: 'false', page }).then((d) => paged(d, type))
export const recommendations = async (type, id, page = 1) => {
  const first = await get(`/${type}/${id}/recommendations`, { page: 1 })
  const path = first.results?.length ? 'recommendations' : 'similar'
  return paged(await get(`/${type}/${id}/${path}`, { page }), type)
}
export const discover = (type, filters, page = 1) =>
  get(`/discover/${type}`, { sort_by: 'popularity.desc', 'vote_count.gte': '150', ...filters, page }).then((d) => paged(d, type))
export const byGenres = (type, genreIds, page = 1) => discover(type, { with_genres: genreIds.join(',') }, page)

export const genres = (type) => get(`/genre/${type}/list`).then((d) => d.genres)

// Melhor vídeo do YouTube: trailer antes de teaser, em português antes de inglês, oficial antes dos outros
function pickTrailer(videos = []) {
  const rank = (v) => (v.type === 'Trailer' ? 4 : 0) + (v.iso_639_1 === 'pt' ? 2 : 0) + (v.official ? 1 : 0)
  const [best] = videos
    .filter((v) => v.site === 'YouTube' && ['Trailer', 'Teaser'].includes(v.type))
    .sort((a, b) => rank(b) - rank(a))
  return best ? { key: best.key, lang: best.iso_639_1 } : null
}

export async function details(type, id) {
  const d = await get(`/${type}/${id}`, { append_to_response: 'credits,videos,watch/providers', include_video_language: 'pt,en,null' })
  const base = normalize(d, type)
  const providers = d['watch/providers']?.results?.BR?.flatrate || []
  const today = new Date().toISOString().slice(0, 10)
  const seasonList = type === 'tv'
    ? (d.seasons || [])
        .filter((s) => s.season_number > 0 && s.episode_count > 0 && s.air_date && s.air_date <= today)
        .sort((a, b) => a.season_number - b.season_number)
        .map((s) => ({ number: s.season_number, name: s.name, episodes: s.episode_count, year: Number(s.air_date.slice(0, 4)) }))
    : []
  const airedEpisodes = seasonList.reduce((n, s) => n + s.episodes, 0)
  return {
    ...base,
    seasonList,
    genres: (d.genres || []).map((g) => g.name),
    runtime: type === 'movie' ? d.runtime || 110 : d.episode_run_time?.[0] || d.last_episode_to_air?.runtime || 45,
    episodes: type === 'tv' ? airedEpisodes || d.number_of_episodes || null : null,
    seasons: type === 'tv' ? seasonList.length || d.number_of_seasons : null,
    tagline: d.tagline,
    cast: (d.credits?.cast || []).slice(0, 12).map((c) => ({ name: c.name, character: c.character, profile_path: c.profile_path })),
    trailer: pickTrailer(d.videos?.results),
    providers: providers.map((p) => ({ name: p.provider_name, logo: p.logo_path })),
  }
}

// Linha salva no banco (cache) para listas e estatísticas
export const toTitleRow = (d) => ({
  media_type: d.media_type,
  tmdb_id: d.tmdb_id,
  title: d.title,
  poster_path: d.poster_path,
  backdrop_path: d.backdrop_path,
  genres: d.genres,
  runtime: d.runtime,
  episodes: d.episodes,
  year: d.year,
})

// Busca por tipo, com ano opcional (se não achar com o ano, tenta sem)
export async function searchTyped(type, query, year) {
  const yearKey = type === 'movie' ? 'primary_release_year' : 'first_air_date_year'
  const run = (y) => get(`/search/${type}`, { query, include_adult: 'false', ...(y ? { [yearKey]: String(y) } : {}) }).then((d) => list(d, type))
  const r = year ? await run(year) : []
  return r.length ? r : run(null)
}
