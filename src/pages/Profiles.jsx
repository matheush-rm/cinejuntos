import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { Avatar } from '../components/ui'
import Icon from '../components/Icon'
import Segmented from '../components/Segmented'
import { THEMES, setTheme, useTheme } from '../lib/theme'

const KINDS = { casal: 'Casal', amigos: 'Amigos', familia: 'Família' }
const COLORS = ['#e50914', '#f5c518', '#46d369', '#0071eb', '#b14aed', '#ff7a00', '#ff4f9a', '#14b8a6']

// "Quem está assistindo?" — escolher, criar ou entrar em grupos + editar perfil
export default function Profiles() {
  const { groups, group, selectGroup, refresh, notify, profile, setProfile } = useApp()
  const nav = useNavigate()
  const theme = useTheme()
  const [mode, setMode] = useState(null)
  const [name, setName] = useState('')
  const [kind, setKind] = useState('casal')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(fn) {
    setBusy(true)
    try {
      const g = await fn()
      await refresh()
      selectGroup(g.id)
      nav('/grupo')
    } catch (e) {
      notify(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveProfile(patch) {
    try {
      setProfile(await api.updateProfile(patch))
      refresh()
    } catch (e) {
      notify(e.message)
    }
  }

  return (
    <div className="page profiles">
      <h1 className="center">Quem está assistindo?</h1>
      <div className="profile-grid">
        {groups.map((g) => (
          <button key={g.id} className={`profile-tile ${group?.id === g.id ? 'active' : ''}`} onClick={() => { selectGroup(g.id); nav('/') }}>
            <div className="tile-avatars">
              {g.members.slice(0, 4).map((m) => <Avatar key={m.id} p={m} size={g.members.length > 2 ? 40 : 56} />)}
            </div>
            <strong>{g.name}</strong>
            <span className="muted small">{KINDS[g.kind]} · {g.members.length} {g.members.length === 1 ? 'pessoa' : 'pessoas'}</span>
          </button>
        ))}
        <button className="profile-tile add" onClick={() => setMode('criar')}>
          <div className="plus"><Icon name="plus" size={40} /></div>
          <strong>Novo grupo</strong>
        </button>
        <button className="profile-tile add" onClick={() => setMode('entrar')}>
          <div className="plus"><Icon name="link" size={36} /></div>
          <strong>Tenho um código</strong>
        </button>
      </div>

      {mode === 'criar' && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); run(() => api.createGroup(name.trim(), kind)) }}>
          <h3>Criar grupo</h3>
          <input placeholder="Nome (ex.: Eu e a Ju)" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          <div className="chips">
            {Object.entries(KINDS).map(([k, l]) => (
              <button type="button" key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
          <button className="btn red" disabled={busy}>Criar</button>
        </form>
      )}
      {mode === 'entrar' && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); run(() => api.joinGroup(code)) }}>
          <h3>Entrar com código de convite</h3>
          <input placeholder="Ex.: A1B2C3" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required maxLength={6} className="code-input" />
          <button className="btn red" disabled={busy}>Entrar no grupo</button>
        </form>
      )}

      {profile && (
        <section className="card form">
          <h3>Seu perfil</h3>
          <div className="profile-edit">
            <Avatar p={profile} size={56} />
            <input defaultValue={profile.username} maxLength={30} onBlur={(e) => e.target.value.trim() && e.target.value !== profile.username && saveProfile({ username: e.target.value.trim() })} />
          </div>
          <div className="colors">
            {COLORS.map((c) => (
              <button key={c} className={`color ${profile.avatar_color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => saveProfile({ avatar_color: c })} aria-label={`Cor ${c}`} />
            ))}
          </div>
          <div>
            <span className="label first">Aparência</span>
            <Segmented className="status-seg" label="Aparência" options={THEMES} value={theme} onChange={setTheme} />
          </div>
          <button className="btn ghost" onClick={() => api.signOut()}>Sair da conta</button>
        </section>
      )}
    </div>
  )
}
export { KINDS }
