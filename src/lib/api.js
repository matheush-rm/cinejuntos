import { createClient } from '@supabase/supabase-js'
import { DEMO, SUPABASE_URL, SUPABASE_KEY } from './config'
import { details, toTitleRow } from './tmdb'
import { demoBackend } from './demo'

function supabaseBackend() {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY)
  const ok = ({ data, error }) => {
    if (error) throw Object.assign(new Error(error.message), { code: error.code, status: error.status })
    return data
  }
  let me = null
  sb.auth.getSession().then(({ data }) => (me = data.session?.user ?? null))

  return {
    async signUp({ email, password, username }) {
      const data = ok(await sb.auth.signUp({
        email,
        password,
        // O link de confirmação volta para o próprio site (e não para o localhost)
        options: { data: { username }, emailRedirectTo: window.location.origin },
      }))
      return { needsConfirmation: !data.session }
    },
    async signIn({ email, password }) {
      ok(await sb.auth.signInWithPassword({ email, password }))
    },
    signOut: () => sb.auth.signOut(),
    async currentUser() {
      const { data } = await sb.auth.getSession()
      me = data.session?.user ?? null
      return me
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => {
        me = s?.user ?? null
        cb(me)
      })
      return () => data.subscription.unsubscribe()
    },

    getProfile: async (id) => ok(await sb.from('profiles').select('*').eq('id', id).single()),
    updateProfile: async (patch) => ok(await sb.from('profiles').update(patch).eq('id', me.id).select().single()),

    async myGroups() {
      const rows = ok(
        await sb
          .from('groups')
          .select('*, group_members(joined_at, profiles(id, username, avatar_color))')
          .order('created_at'),
      )
      return rows.map(({ group_members, ...g }) => ({
        ...g,
        members: group_members.map((m) => m.profiles).filter(Boolean),
      }))
    },
    createGroup: async (name, kind) => ok(await sb.rpc('create_group', { p_name: name, p_kind: kind })),
    joinGroup: async (code) => ok(await sb.rpc('join_group', { p_code: code })),
    leaveGroup: async (id) => ok(await sb.rpc('leave_group', { p_group: id })),
    renameGroup: async (id, name) => ok(await sb.from('groups').update({ name }).eq('id', id)),

    upsertTitle: async (row) => ok(await sb.from('titles').upsert({ ...row, updated_at: new Date().toISOString() })),

    getEntries: async (userIds) =>
      ok(await sb.from('entries').select('*, titles(*)').in('user_id', userIds).order('updated_at', { ascending: false })),
    getTitleEntries: async (userIds, media_type, tmdb_id) =>
      ok(
        await sb
          .from('entries')
          .select('*')
          .in('user_id', userIds)
          .eq('media_type', media_type)
          .eq('tmdb_id', tmdb_id),
      ),
    saveEntry: async (e) =>
      ok(
        await sb
          .from('entries')
          .upsert({ ...e, user_id: me.id, updated_at: new Date().toISOString() })
          .select()
          .single(),
      ),
    deleteEntry: async (media_type, tmdb_id) =>
      ok(await sb.from('entries').delete().match({ user_id: me.id, media_type, tmdb_id })),

    setEntries: async (media_type, tmdb_id, status, users) =>
      ok(await sb.rpc('set_entries', { p_media_type: media_type, p_tmdb_id: tmdb_id, p_status: status, p_users: users })),

    getWatchlist: async (groupId) =>
      ok(await sb.from('watchlist').select('*, titles(*)').eq('group_id', groupId).order('added_at', { ascending: false })),
    addToWatchlist: async (groupId, media_type, tmdb_id) =>
      ok(await sb.from('watchlist').upsert({ group_id: groupId, media_type, tmdb_id, added_by: me.id }, { ignoreDuplicates: true })),
    removeFromWatchlist: async (groupId, media_type, tmdb_id) =>
      ok(await sb.from('watchlist').delete().match({ group_id: groupId, media_type, tmdb_id })),

    getSessions: async (userIds) =>
      ok(
        await sb
          .from('sessions')
          .select('*, titles(*)')
          .overlaps('participants', userIds)
          .order('watched_on', { ascending: false })
          .order('created_at', { ascending: false }),
      ),
    logSession: async (s) =>
      ok(
        await sb.rpc('log_session', {
          p_group: s.group_id,
          p_media_type: s.media_type,
          p_tmdb_id: s.tmdb_id,
          p_watched_on: s.watched_on,
          p_minutes: s.minutes,
          p_episodes: s.episodes,
          p_participants: s.participants,
          p_progress: s.progress ?? null,
        }),
      ),
    deleteSession: async (id) => ok(await sb.from('sessions').delete().eq('id', id)),

    // Nunca lança: registrar erro não pode causar outro erro
    async reportError(e) {
      try {
        if (!me) return
        await sb.from('client_errors').insert({
          message: String(e.message || e).slice(0, 2000),
          stack: String(e.stack || '').slice(0, 8000),
          url: location.pathname.slice(0, 500),
          user_agent: navigator.userAgent.slice(0, 500),
        })
      } catch { /* ignora */ }
    },
  }
}

export const api = DEMO ? demoBackend() : supabaseBackend()

// Garante que o título está no cache do banco antes de ser referenciado
const ensured = new Set()
export async function ensureTitle(media_type, tmdb_id, loaded) {
  const key = `${media_type}:${tmdb_id}`
  if (ensured.has(key)) return
  const d = loaded?.genres ? loaded : await details(media_type, tmdb_id)
  await api.upsertTitle(toTitleRow(d))
  ensured.add(key)
}

// "+" e "Quero ver" são a mesma coisa: entra na lista do grupo e fica como "Quero ver" para quem tocou.
// Quem já tem o título marcado (ex.: Assistido) mantém a marcação e só coloca na lista, para rever junto.
export async function wantToWatch(group, userId, { media_type, tmdb_id }) {
  await ensureTitle(media_type, tmdb_id)
  const [mine] = await api.getTitleEntries([userId], media_type, tmdb_id)
  if (!mine) await api.saveEntry({ media_type, tmdb_id, status: 'quero_ver', episodes_watched: 0, times_watched: 0, favorite: false })
  await api.addToWatchlist(group.id, media_type, tmdb_id)
}

// Sai da lista do grupo quando todo mundo já viu (ou abandonou). Se falta alguém, continua lá.
export async function clearIfAllSeen(group, media_type, tmdb_id) {
  if (!group) return
  const ids = group.members.map((m) => m.id)
  const entries = await api.getTitleEntries(ids, media_type, tmdb_id)
  const done = (id) => ['assistido', 'abandonado'].includes(entries.find((e) => e.user_id === id)?.status)
  if (ids.every(done)) await api.removeFromWatchlist(group.id, media_type, tmdb_id)
}
