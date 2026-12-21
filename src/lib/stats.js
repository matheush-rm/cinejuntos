export const STATUS = {
  assistindo: { label: 'Assistindo', color: '#46d369' },
  assistido: { label: 'Assistido', color: '#0071eb' },
  quero_ver: { label: 'Quero ver', color: '#a3a3a3' },
  pausado: { label: 'Pausado', color: '#f5c518' },
  abandonado: { label: 'Abandonado', color: '#e50914' },
}
export const STATUS_ORDER = ['assistindo', 'assistido', 'quero_ver', 'pausado', 'abandonado']

export function fmtMinutes(min) {
  min = Math.round(min || 0)
  if (min < 60) return `${min}min`
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  return [d && `${d}d`, h && `${h}h`, !d && m && `${m}min`].filter(Boolean).join(' ')
}

const key = (x) => `${x.media_type}:${x.tmdb_id}`
const seen = (e) => e.status === 'assistido' || e.status === 'assistindo' || e.episodes_watched > 0

// Tempo assistido: juntos (sessão com 2+ pessoas do grupo) x sozinho
export function timeStats(members, sessions) {
  const ids = new Set(members.map((m) => m.id))
  const per = Object.fromEntries(members.map((m) => [m.id, { total: 0, together: 0, solo: 0, sessions: 0 }]))
  const pairs = {}
  let groupTogether = 0
  let allTogether = 0
  for (const s of sessions) {
    const inGroup = s.participants.filter((p) => ids.has(p))
    if (!inGroup.length) continue
    const together = inGroup.length >= 2
    if (together) groupTogether += s.minutes
    if (inGroup.length === ids.size && ids.size >= 2) allTogether += s.minutes
    for (const p of inGroup) {
      per[p].total += s.minutes
      per[p].sessions++
      per[p][together ? 'together' : 'solo'] += s.minutes
    }
    for (let i = 0; i < inGroup.length; i++)
      for (let j = i + 1; j < inGroup.length; j++) {
        const k = [inGroup[i], inGroup[j]].sort().join('|')
        pairs[k] = (pairs[k] || 0) + s.minutes
      }
  }
  return { per, pairs, groupTogether, allTogether }
}

// Últimos N meses: minutos juntos x sozinho de um usuário
export function monthly(userId, memberIds, sessions, months = 6) {
  const now = new Date()
  const buckets = []
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    buckets.push({ key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''), together: 0, solo: 0 })
  }
  const ids = new Set(memberIds)
  for (const s of sessions) {
    if (!s.participants.includes(userId)) continue
    const b = buckets.find((x) => x.key === s.watched_on.slice(0, 7))
    if (!b) continue
    const n = s.participants.filter((p) => ids.has(p)).length
    b[n >= 2 ? 'together' : 'solo'] += s.minutes
  }
  return buckets
}

// Peso por gênero: cada título visto conta 1 + bônus pela nota
export function genreProfile(entries) {
  const g = {}
  for (const e of entries) {
    if (!seen(e) || !e.titles) continue
    const w = 1 + (e.score ? (e.score - 5) / 5 : 0)
    for (const name of e.titles.genres || []) g[name] = (g[name] || 0) + Math.max(w, 0.2)
  }
  return g
}
export const topGenres = (profile, n = 5) =>
  Object.entries(profile).sort((a, b) => b[1] - a[1]).slice(0, n)

function cosine(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  let dot = 0, na = 0, nb = 0
  for (const k of keys) {
    dot += (a[k] || 0) * (b[k] || 0)
    na += (a[k] || 0) ** 2
    nb += (b[k] || 0) ** 2
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

export function groupInsights(members, entries) {
  const byUser = Object.fromEntries(members.map((m) => [m.id, entries.filter((e) => e.user_id === m.id)]))
  const profiles = Object.fromEntries(members.map((m) => [m.id, genreProfile(byUser[m.id])]))

  // Gêneros em comum: presentes no top 8 de todo mundo
  const tops = members.map((m) => new Set(topGenres(profiles[m.id], 8).map(([g]) => g)))
  const common = tops.length ? [...tops[0]].filter((g) => tops.every((t) => t.has(g))) : []
  const groupProfile = {}
  for (const m of members) for (const [g, v] of Object.entries(profiles[m.id])) groupProfile[g] = (groupProfile[g] || 0) + v

  // Títulos: quem viu, notas
  const titles = {}
  for (const e of entries) {
    const k = key(e)
    titles[k] ||= { key: k, titles: e.titles, media_type: e.media_type, tmdb_id: e.tmdb_id, seenBy: [], scores: {}, wantBy: [], reviews: [] }
    if (seen(e)) titles[k].seenBy.push(e.user_id)
    if (e.status === 'quero_ver') titles[k].wantBy.push(e.user_id)
    if (e.score) titles[k].scores[e.user_id] = e.score
    if (e.review) titles[k].reviews.push({ user_id: e.user_id, review: e.review, score: e.score })
  }
  const all = Object.values(titles)
  const n = members.length
  const seenByAll = n >= 2 ? all.filter((t) => t.seenBy.length === n) : []
  const wantByAll = n >= 2 ? all.filter((t) => t.wantBy.length === n) : []
  const rated = all
    .map((t) => {
      const s = Object.values(t.scores)
      return { ...t, avg: s.length ? s.reduce((a, b) => a + b, 0) / s.length : null, nScores: s.length, spread: s.length >= 2 ? Math.max(...s) - Math.min(...s) : 0 }
    })
    .filter((t) => t.avg != null)
  const bestRated = rated.filter((t) => t.nScores >= Math.min(2, n)).sort((a, b) => b.avg - a.avg).slice(0, 10)
  const disagreements = rated.filter((t) => t.spread >= 3).sort((a, b) => b.spread - a.spread).slice(0, 6)

  // Compatibilidade entre pares: gostos de gênero + concordância nas notas
  const compat = []
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const a = members[i].id, b = members[j].id
      const g = cosine(profiles[a], profiles[b])
      const both = all.filter((t) => t.scores[a] && t.scores[b])
      const agree = both.length ? 1 - both.reduce((s, t) => s + Math.abs(t.scores[a] - t.scores[b]), 0) / both.length / 9 : null
      const value = agree == null ? g : g * 0.6 + agree * 0.4
      compat.push({ a, b, value: Math.round(value * 100), shared: all.filter((t) => t.seenBy.includes(a) && t.seenBy.includes(b)).length })
    }

  // Mais revistos: soma das vezes de todo mundo
  const rewatched = Object.values(
    entries.reduce((acc, e) => {
      if ((e.times_watched || 0) < 2) return acc
      const k = key(e)
      acc[k] ||= { key: k, titles: e.titles, media_type: e.media_type, tmdb_id: e.tmdb_id, times: 0 }
      acc[k].times += e.times_watched
      return acc
    }, {}),
  ).sort((a, b) => b.times - a.times).slice(0, 12)

  return { profiles, groupProfile, common, seenByAll, wantByAll, bestRated, disagreements, compat, rewatched }
}

export function listSummary(entries) {
  const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0]))
  let scoreSum = 0, scoreN = 0, minutes = 0
  for (const e of entries) {
    counts[e.status]++
    if (e.score) {
      scoreSum += e.score
      scoreN++
    }
    const t = e.titles
    if (!t) continue
    if (e.media_type === 'movie' && e.status === 'assistido') minutes += (t.runtime || 0) * Math.max(1, e.times_watched || 0)
    if (e.media_type === 'tv') minutes += (e.episodes_watched || 0) * (t.runtime || 0)
  }
  return { counts, mean: scoreN ? scoreSum / scoreN : null, minutes, total: entries.length }
}

// Temporadas: o progresso é guardado como "episódios assistidos desde o início".
// Fim da temporada n = soma dos episódios da T1 até a Tn.
export function seasonEnd(seasons, n) {
  return seasons.filter((s) => s.number <= n).reduce((a, s) => a + s.episodes, 0)
}
// Temporadas completas para um progresso
export function seasonsDone(seasons, count) {
  let acc = 0, done = 0
  for (const s of seasons) {
    acc += s.episodes
    if (count >= acc) done = s.number
    else break
  }
  return done
}
