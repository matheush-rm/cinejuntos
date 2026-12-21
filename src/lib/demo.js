// Backend local (localStorage) usado quando o Supabase não está configurado.
// Ótimo para testar o app antes de criar o banco. Os dados ficam só neste navegador.
const KEY = 'cinejuntos-demo-v1'
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))
const COLORS = ['#e50914', '#f5c518', '#46d369', '#0071eb', '#b14aed', '#ff7a00']

export function demoBackend() {
  const load = () => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || null
    } catch {
      return null
    }
  }
  let db = load() || {
    accounts: [], profiles: [], groups: [], members: [], titles: [], entries: [], watchlist: [], sessions: [], me: null,
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(db))
  const listeners = new Set()
  const emit = () => listeners.forEach((l) => l(user()))
  const user = () => (db.me ? { id: db.me, email: db.accounts.find((a) => a.id === db.me)?.email } : null)
  const meId = () => {
    if (!db.me) throw new Error('Faça login')
    return db.me
  }
  const title = (m, t) => db.titles.find((x) => x.media_type === m && x.tmdb_id === t) || null
  const withTitle = (r) => ({ ...r, titles: title(r.media_type, r.tmdb_id) })
  const sameKey = (a, b) => a.media_type === b.media_type && a.tmdb_id === b.tmdb_id
  const delay = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 60))
  const code = () => Math.random().toString(36).slice(2, 8).toUpperCase()

  const upsertEntry = (user_id, media_type, tmdb_id, patch) => {
    let e = db.entries.find((x) => x.user_id === user_id && x.media_type === media_type && x.tmdb_id === tmdb_id)
    if (!e) {
      e = { user_id, media_type, tmdb_id, status: 'quero_ver', score: null, review: null, episodes_watched: 0, times_watched: 0, favorite: false }
      db.entries.push(e)
    }
    Object.assign(e, typeof patch === 'function' ? patch(e) : patch, { updated_at: new Date().toISOString() })
    return e
  }

  return {
    demo: true,
    async signUp({ email, password, username }) {
      if (db.accounts.some((a) => a.email === email)) throw new Error('Esse email já está cadastrado')
      const id = uid()
      db.accounts.push({ id, email, password })
      db.profiles.push({ id, username: username || email.split('@')[0], avatar_color: COLORS[db.profiles.length % 6] })
      // Parceiro(a) fictício(a) para dar pra testar o modo casal sozinho
      const pid = uid()
      db.profiles.push({ id: pid, username: 'Mozão (demo)', avatar_color: '#b14aed' })
      const g = { id: uid(), name: 'Nós dois', kind: 'casal', invite_code: code(), created_by: id, created_at: new Date().toISOString() }
      db.groups.push(g)
      db.members.push({ group_id: g.id, user_id: id }, { group_id: g.id, user_id: pid })
      db.me = id
      save()
      emit()
      return { needsConfirmation: false }
    },
    async signIn({ email, password }) {
      const a = db.accounts.find((x) => x.email === email && x.password === password)
      if (!a) throw new Error('Email ou senha incorretos')
      db.me = a.id
      save()
      emit()
    },
    async signOut() {
      db.me = null
      save()
      emit()
    },
    currentUser: async () => user(),
    onAuthChange(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },

    getProfile: async (id) => delay(db.profiles.find((p) => p.id === id)),
    async updateProfile(patch) {
      const p = db.profiles.find((x) => x.id === meId())
      Object.assign(p, patch)
      save()
      return delay(p)
    },

    async myGroups() {
      const me = meId()
      const mine = db.members.filter((m) => m.user_id === me).map((m) => m.group_id)
      return delay(
        db.groups
          .filter((g) => mine.includes(g.id))
          .map((g) => ({
            ...g,
            members: db.members.filter((m) => m.group_id === g.id).map((m) => db.profiles.find((p) => p.id === m.user_id)),
          })),
      )
    },
    async createGroup(name, kind) {
      const g = { id: uid(), name, kind, invite_code: code(), created_by: meId(), created_at: new Date().toISOString() }
      db.groups.push(g)
      db.members.push({ group_id: g.id, user_id: meId() })
      save()
      return delay(g)
    },
    async joinGroup(c) {
      const g = db.groups.find((x) => x.invite_code === c.trim().toUpperCase())
      if (!g) throw new Error('Código de convite inválido')
      if (!db.members.some((m) => m.group_id === g.id && m.user_id === meId())) db.members.push({ group_id: g.id, user_id: meId() })
      save()
      return delay(g)
    },
    async leaveGroup(id) {
      db.members = db.members.filter((m) => !(m.group_id === id && m.user_id === meId()))
      save()
    },
    async renameGroup(id, name) {
      db.groups.find((g) => g.id === id).name = name
      save()
    },

    async upsertTitle(row) {
      db.titles = db.titles.filter((t) => !sameKey(t, row)).concat(row)
      save()
    },

    getEntries: async (ids) =>
      delay(db.entries.filter((e) => ids.includes(e.user_id)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(withTitle)),
    getTitleEntries: async (ids, m, t) =>
      delay(db.entries.filter((e) => ids.includes(e.user_id) && e.media_type === m && e.tmdb_id === t)),
    async saveEntry(e) {
      const r = upsertEntry(meId(), e.media_type, e.tmdb_id, e)
      save()
      return delay(r)
    },
    async deleteEntry(m, t) {
      db.entries = db.entries.filter((e) => !(e.user_id === meId() && e.media_type === m && e.tmdb_id === t))
      save()
    },

    async setEntries(media_type, tmdb_id, status, users) {
      const total = title(media_type, tmdb_id)?.episodes
      for (const u of users)
        upsertEntry(u, media_type, tmdb_id, (e) => ({
          status: e.status === 'assistido' && status === 'quero_ver' ? e.status : status,
          episodes_watched: Math.max(e.episodes_watched, status === 'assistido' && media_type === 'tv' ? total || 0 : 0),
          times_watched: Math.max(e.times_watched || 0, status === 'assistido' ? 1 : 0),
        }))
      save()
    },

    getWatchlist: async (gid) =>
      delay(db.watchlist.filter((w) => w.group_id === gid).sort((a, b) => b.added_at.localeCompare(a.added_at)).map(withTitle)),
    async addToWatchlist(group_id, media_type, tmdb_id) {
      if (!db.watchlist.some((w) => w.group_id === group_id && w.media_type === media_type && w.tmdb_id === tmdb_id))
        db.watchlist.push({ group_id, media_type, tmdb_id, added_by: meId(), added_at: new Date().toISOString() })
      save()
    },
    async removeFromWatchlist(group_id, m, t) {
      db.watchlist = db.watchlist.filter((w) => !(w.group_id === group_id && w.media_type === m && w.tmdb_id === t))
      save()
    },

    getSessions: async (ids) =>
      delay(
        db.sessions
          .filter((s) => s.participants.some((p) => ids.includes(p)))
          .sort((a, b) => b.watched_on.localeCompare(a.watched_on) || b.created_at.localeCompare(a.created_at))
          .map(withTitle),
      ),
    async logSession(s) {
      const total0 = title(s.media_type, s.tmdb_id)?.episodes
      if (s.media_type === 'tv' && total0 && ((s.progress || 0) > total0 || (s.episodes || 0) > total0)) throw new Error(`Essa série tem só ${total0} episódios`)
      const { progress: _p, ...rest } = s
      const row = { id: uid(), ...rest, watched_on: s.watched_on || new Date().toISOString().slice(0, 10), created_by: meId(), created_at: new Date().toISOString() }
      db.sessions.push(row)
      const total = title(s.media_type, s.tmdb_id)?.episodes
      for (const u of s.participants) {
        if (s.media_type === 'movie') upsertEntry(u, s.media_type, s.tmdb_id, (e) => ({ status: 'assistido', times_watched: (e.times_watched || 0) + 1 }))
        else
          upsertEntry(u, s.media_type, s.tmdb_id, (e) => {
            const ep = s.progress != null ? Math.max(e.episodes_watched, s.progress) : e.episodes_watched + (s.episodes || 0)
            const done = total && ep >= total
            return {
              episodes_watched: done ? total : ep,
              status: done ? 'assistido' : ['quero_ver', 'pausado'].includes(e.status) ? 'assistindo' : e.status,
            }
          })
      }
      save()
      return delay(row)
    },
    async reportError(e) {
      console.error('[demo] erro registrado:', e)
    },
    async deleteSession(id) {
      const s = db.sessions.find((x) => x.id === id)
      if (s?.media_type === 'movie')
        for (const e of db.entries)
          if (e.media_type === s.media_type && e.tmdb_id === s.tmdb_id && s.participants.includes(e.user_id)) e.times_watched = Math.max(0, (e.times_watched || 0) - 1)
      db.sessions = db.sessions.filter((s) => s.id !== id)
      save()
    },
  }
}
