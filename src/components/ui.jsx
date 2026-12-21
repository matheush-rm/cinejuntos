import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { img } from '../lib/tmdb'
import { STATUS } from '../lib/stats'
import { useApp } from '../lib/store'
import Icon from './Icon'
import { FadeImg } from '../lib/motion'

export function Avatar({ p, size = 32, ring }) {
  if (!p) return null
  return (
    <span
      className={`avatar ${ring ? 'ring' : ''}`}
      style={{ background: p.avatar_color, width: size, height: size, fontSize: size * 0.45 }}
      title={p.username}
    >
      {p.username?.[0]?.toUpperCase()}
    </span>
  )
}

export function Poster({ item, badge, children, wide }) {
  const t = item.titles || item
  const portrait = img(t.poster_path)
  const land = img(t.backdrop_path || t.poster_path, 'w500')
  // Celular: capa em pé. Computador: imagem deitada com o nome por cima (como na Netflix).
  return (
    <Link to={`/t/${item.media_type}/${item.tmdb_id}`} className={`poster ${wide ? 'wide' : ''}`} title={t.title}>
      {portrait && !wide && <FadeImg className="portrait" src={portrait} alt={t.title} loading="lazy" />}
      {land && <FadeImg className="land" src={land} alt={t.title} loading="lazy" />}
      {!portrait && !land && <div className="noimg">{t.title}</div>}
      <span className="poster-name">{t.title}</span>
      {badge}
      {children}
    </Link>
  )
}

export function Row({ title, items, loading, wide, render, empty, action }) {
  if (!loading && !items?.length && !empty) return null
  return (
    <section className="row">
      <div className="row-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="row-scroll">
        {loading
          ? Array.from({ length: 6 }, (_, i) => <div key={i} className={`poster skeleton ${wide ? 'wide' : ''}`} />)
          : items?.length
            ? items.map((it, i) => (render ? render(it, i) : <Poster key={`${it.media_type}${it.tmdb_id}`} item={it} wide={wide} />))
            : <p className="muted pad">{empty}</p>}
      </div>
    </section>
  )
}

export function Grid({ items, loading, render }) {
  return (
    <div className="grid">
      {loading
        ? Array.from({ length: 12 }, (_, i) => <div key={i} className="poster skeleton" />)
        : items.map((it) => (render ? render(it) : <Poster key={`${it.media_type}${it.tmdb_id}`} item={it} />))}
    </div>
  )
}

export const StatusPill = ({ s }) => <span className={`status-text s-${s}`}>{STATUS[s]?.label}</span>

export function Score({ value, size = 'md' }) {
  if (!value) return <span className="muted">–</span>
  return <span className={`score ${size}`}><Icon name="star" size={size === 'lg' ? 18 : 14} />{Number(value).toFixed(value % 1 ? 1 : 0)}</span>
}

export function Spinner() {
  return <div className="spinner" aria-label="Carregando" />
}

export function Modal({ title, onClose: onClosed, children }) {
  const [closing, setClosing] = useState(false)
  const onClose = () => {
    if (closing) return
    setClosing(true)
    setTimeout(onClosed, 200)
  }
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [onClose])
  return (
    <div className={`modal-bg ${closing ? 'closing' : ''}`} onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const tabs = [
  ['/', 'Início', 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z'],
  ['/buscar', 'Buscar', 'M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.8 4.8-1.4 1.4-4.8-4.8A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z'],
  ['/sugestoes', 'Sugestões', 'M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.2 5.8 20.9l1.6-7L2 9.2l7.1-.6z'],
  ['/lista', 'Lista', 'M4 5h16v2H4zm0 6h16v2H4zm0 6h10v2H4z'],
  ['/grupo', 'Grupo', 'M8 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm8 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM1 20c0-3.3 3.1-6 7-6s7 2.7 7 6zm15 0c0-1.8-.6-3.4-1.7-4.6 3.4-.4 6.7 1.5 6.7 4.6z'],
]

export function Nav() {
  const { profile, group } = useApp()
  return (
    <>
      <header className="topbar">
        <Link to="/" className="logo">CINE<span>JUNTOS</span></Link>
        <nav className="top-links">
          {tabs.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>
          ))}
        </nav>
        <Link to="/perfis" className="who" title="Trocar de grupo">
          {group && <span className="who-name">{group.name}</span>}
          <Avatar p={profile} size={30} />
        </Link>
      </header>
      <nav className="bottombar">
        {tabs.map(([to, label, d]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <svg viewBox="0 0 24 24" width="22" height="22"><path d={d} fill="currentColor" /></svg>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  )
}
