import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { fmtMinutes, groupInsights, monthly, timeStats, topGenres } from '../lib/stats'
import { Avatar, Poster, Row, Score, Spinner } from '../components/ui'
import { KINDS } from './Profiles'
import Icon from '../components/Icon'
import { useCountUp } from '../lib/motion'

export default function Group() {
  const { user, group, groups, members, memberIds, memberById, notify, refresh, selectGroup } = useApp()
  const sessions = useAsync(() => api.getSessions(memberIds), [memberIds.join()])
  const entries = useAsync(() => api.getEntries(memberIds), [memberIds.join()])
  const t = sessions.data ? timeStats(members, sessions.data) : null
  const togetherMin = t ? (members.length === 2 ? t.allTogether : t.groupTogether) : 0
  const shownMin = useCountUp(togetherMin, 1100)

  if (!group)
    return (
      <div className="page center">
        <h1>Sem grupo ainda</h1>
        <p className="muted">Crie um grupo para o casal ou para os amigos e convide com um código.</p>
        <Link to="/perfis" className="btn red">Criar ou entrar em um grupo</Link>
      </div>
    )
  if (sessions.loading || entries.loading) return <div className="page center"><Spinner /></div>

  const ins = groupInsights(members, entries.data)
  const myMonths = monthly(user.id, memberIds, sessions.data)
  const maxMonth = Math.max(1, ...myMonths.map((m) => m.together + m.solo))
  const maxTime = Math.max(1, ...members.map((m) => t.per[m.id].total))
  const isCouple = members.length === 2

  async function share() {
    const link = `${location.origin}/entrar/${group.invite_code}`
    const text = `Entra no nosso grupo "${group.name}" no CineJuntos!\n${link}`
    if (navigator.share) navigator.share({ title: 'CineJuntos', text }).catch(() => {})
    else {
      await navigator.clipboard?.writeText(text)
      notify('Convite copiado!')
    }
  }
  async function leave() {
    if (!confirm(`Sair de "${group.name}"?`)) return
    await api.leaveGroup(group.id)
    selectGroup(null)
    refresh()
  }

  return (
    <div className="page group">
      {groups.length > 1 && (
        <div className="chips scroll">
          {groups.map((g) => (
            <button key={g.id} className={`chip ${g.id === group.id ? 'on' : ''}`} onClick={() => selectGroup(g.id)}>{g.name}</button>
          ))}
          <Link to="/perfis" className="chip">+ Grupo</Link>
        </div>
      )}
      <div className="group-head">
        <div>
          <span className="eyebrow">{KINDS[group.kind]}</span>
          <h1>{group.name}</h1>
        </div>
        <button className="invite" onClick={share}>
          <span className="muted small">Código de convite</span>
          <strong>{group.invite_code}</strong>
          <span className="small invite-cta"><Icon name="link" size={16} /> Enviar link</span>
        </button>
      </div>
      <div className="member-row">
        {members.map((m) => (
          <Link key={m.id} to={m.id === user.id ? '/lista' : `/lista?u=${m.id}`} className="member">
            <Avatar p={m} size={52} />
            <span>{m.id === user.id ? 'Eu' : m.username}</span>
          </Link>
        ))}
      </div>

      {/* Tempo juntos x sozinho */}
      <section className="card time-card">
        <span className="eyebrow">Tempo de tela</span>
        <div className="big-number">{fmtMinutes(shownMin)}</div>
        <p className="muted">{isCouple ? 'assistindo juntos' : 'em sessões com 2 ou mais do grupo'} · {plural(sessions.data.filter((s) => s.participants.filter((p) => memberById[p]).length >= 2).length, 'sessão', 'sessões')}</p>
        <div className="time-bars">
          {members.map((m) => {
            const p = t.per[m.id]
            return (
              <div key={m.id} className="time-bar">
                <div className="time-label"><Avatar p={m} size={22} /> <span>{m.id === user.id ? 'Eu' : m.username}</span><span className="muted small">{fmtMinutes(p.total)}</span></div>
                <div className="stack grow-x" style={{ width: `${(p.total / maxTime) * 100}%` }}>
                  <i className="together" style={{ flex: p.together }} />
                  <i className="solo" style={{ flex: p.solo }} />
                </div>
                <div className="small muted">Juntos {fmtMinutes(p.together)} · Sozinho(a) {fmtMinutes(p.solo)}</div>
              </div>
            )
          })}
        </div>
        <div className="legend"><span><i className="together" />Juntos</span><span><i className="solo" />Sozinho(a)</span></div>

        {members.length > 2 && Object.keys(t.pairs).length > 0 && (
          <>
            <h4>Duplas que mais assistem juntas</h4>
            {Object.entries(t.pairs).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => {
              const [a, b] = k.split('|')
              return (
                <div key={k} className="pair"><Avatar p={memberById[a]} size={24} /><Avatar p={memberById[b]} size={24} /><span>{memberById[a]?.username} & {memberById[b]?.username}</span><strong>{fmtMinutes(v)}</strong></div>
              )
            })}
          </>
        )}

        <h4>Seus últimos 6 meses</h4>
        <div className="months">
          {myMonths.map((m) => (
            <div key={m.key} className="month">
              <div className="month-col" title={`${fmtMinutes(m.together)} juntos · ${fmtMinutes(m.solo)} sozinho`}>
                <i className="solo" style={{ height: `${(m.solo / maxMonth) * 100}%` }} />
                <i className="together" style={{ height: `${(m.together / maxMonth) * 100}%` }} />
              </div>
              <span>{m.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Compatibilidade */}
      {ins.compat.length > 0 && (
        <section className="card">
          <span className="eyebrow">Compatibilidade</span>
          {ins.compat.map((c) => (
            <div key={c.a + c.b} className="compat">
              <Avatar p={memberById[c.a]} size={34} /><span className="heart" style={{ color: c.value >= 70 ? '#e50914' : c.value >= 40 ? '#ff7a00' : '#777' }}><Icon name="heart" size={20} /></span><Avatar p={memberById[c.b]} size={34} />
              <div><strong>{c.value}%</strong> <span className="muted small">de gosto em comum · {c.shared} títulos vistos pelos dois</span></div>
            </div>
          ))}
          {ins.common.length > 0 && (
            <>
              <h4>Gêneros que {members.length > 2 ? 'todos' : 'os dois'} amam</h4>
              <div className="chips wrap">{ins.common.map((g) => <span key={g} className="chip on">{g}</span>)}</div>
            </>
          )}
        </section>
      )}

      {/* Gêneros por pessoa */}
      <section className="card">
        <span className="eyebrow">Temas mais assistidos</span>
        <div className="genre-cols">
          {members.map((m) => {
            const top = topGenres(ins.profiles[m.id], 5)
            const max = top[0]?.[1] || 1
            return (
              <div key={m.id}>
                <div className="time-label"><Avatar p={m} size={22} /><strong>{m.id === user.id ? 'Eu' : m.username}</strong></div>
                {top.length === 0 && <p className="muted small">Sem títulos assistidos ainda.</p>}
                {top.map(([g, v]) => (
                  <div key={g} className="genre-bar"><span>{g}</span><div><i style={{ width: `${(v / max) * 100}%`, background: m.avatar_color }} /></div></div>
                ))}
              </div>
            )
          })}
        </div>
      </section>

      {ins.bestRated.length > 0 && (
        <Row title="Mais bem avaliados pelo grupo" items={ins.bestRated}
          render={(it) => <Poster key={it.key} item={it} badge={<span className="badge"><Score value={it.avg} /></span>} />} />
      )}
      {ins.rewatched.length > 0 && (
        <Row title="Mais revistos" items={ins.rewatched}
          render={(it) => <Poster key={it.key} item={it} badge={<span className="badge">{it.times}x</span>} />} />
      )}
      {ins.seenByAll.length > 0 && <Row title={members.length > 2 ? 'Todo mundo já viu' : 'Vocês dois já viram'} items={ins.seenByAll} render={(it) => <Poster key={it.key} item={it} />} />}
      {ins.wantByAll.length > 0 && <Row title="Todo mundo quer ver" items={ins.wantByAll} render={(it) => <Poster key={it.key} item={it} />} />}

      {ins.disagreements.length > 0 && (
        <section className="card">
          <span className="eyebrow">Onde vocês mais discordam</span>
          {ins.disagreements.map((d) => (
            <Link key={d.key} to={`/t/${d.media_type}/${d.tmdb_id}`} className="treta">
              <strong>{d.titles?.title}</strong>
              <div className="treta-scores">
                {Object.entries(d.scores).map(([u, s]) => <span key={u}><Avatar p={memberById[u]} size={20} /> {s}</span>)}
              </div>
            </Link>
          ))}
        </section>
      )}

      <section className="card">
        <span className="eyebrow">Atividade recente</span>
        {sessions.data.length === 0 && <p className="muted">Nenhuma sessão ainda. Abra um filme e toque em “Registrar que assistimos”.</p>}
        {sessions.data.slice(0, 15).map((s) => (
          <Link key={s.id} to={`/t/${s.media_type}/${s.tmdb_id}`} className="session">
            <div className="avatars">{s.participants.map((p) => <Avatar key={p} p={memberById[p]} size={24} />)}</div>
            <span className="grow">{s.titles?.title}</span>
            <span className="muted small">{new Date(s.watched_on + 'T12:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} · {fmtMinutes(s.minutes)}</span>
          </Link>
        ))}
      </section>

      <div className="center pad">
        <Link to="/importar" className="btn gray small"><Icon name="upload" size={18} /> Importar lista de filmes</Link>{' '}
        <button className="btn ghost small" onClick={leave}>Sair do grupo</button>
      </div>
    </div>
  )
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
