import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from './api'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined = carregando
  const [profile, setProfile] = useState(null)
  const [groups, setGroups] = useState([])
  const [activeId, setActiveId] = useState(() => localStorage.getItem('cj-group'))
  const [toast, setToast] = useState(null)
  const toastTimer = useRef()

  // Link de convite: /entrar/CODIGO guarda o código até a pessoa estar logada
  const [invite, setInvite] = useState(() => {
    const m = location.pathname.match(/^\/entrar\/([A-Za-z0-9]{4,12})\/?$/)
    if (m) {
      localStorage.setItem('cj-invite', m[1].toUpperCase())
    }
    return localStorage.getItem('cj-invite')
  })

  useEffect(() => {
    api.currentUser().then(setUser)
    return api.onAuthChange(setUser)
  }, [])

  const refresh = useCallback(async () => {
    if (!user) return
    const [p, g] = await Promise.all([api.getProfile(user.id), api.myGroups()])
    setProfile(p)
    setGroups(g)
  }, [user])

  useEffect(() => {
    if (user) refresh().catch((e) => notify(e.message))
    else {
      setProfile(null)
      setGroups([])
    }
  }, [user, refresh])

  useEffect(() => {
    if (!user || !profile || !invite) return
    localStorage.removeItem('cj-invite')
    setInvite(null)
    api
      .joinGroup(invite)
      .then(async (g) => {
        await refresh()
        selectGroup(g.id)
        notify(`Você entrou em “${g.name}” 🎉`)
      })
      .catch((e) => notify(e.message))
  }, [user, profile, invite]) // eslint-disable-line react-hooks/exhaustive-deps

  const selectGroup = (id) => {
    setActiveId(id)
    if (id) localStorage.setItem('cj-group', id)
    else localStorage.removeItem('cj-group')
  }

  function notify(msg) {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }

  const group = groups.find((g) => g.id === activeId) || groups[0] || null
  const members = group ? group.members : profile ? [profile] : []
  const memberIds = members.map((m) => m.id)
  const memberById = Object.fromEntries(members.map((m) => [m.id, m]))

  return (
    <Ctx.Provider value={{ user, profile, groups, group, members, memberIds, memberById, refresh, selectGroup, notify, setProfile, invite }}>
      {children}
      {toast && <div className="toast">{toast}</div>}
    </Ctx.Provider>
  )
}

// Carregamento assíncrono simples com recarga
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    Promise.resolve()
      .then(fn)
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((error) => alive && setState({ data: null, loading: false, error }))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { ...state, reload: () => setTick((t) => t + 1) }
}
