import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { img } from '../lib/tmdb'
import { STATUS } from '../lib/stats'
import { useApp } from '../lib/store'
import Icon from './Icon'
import { FadeImg } from '../lib/motion'
import { usePaged } from '../lib/paged'
import { useHoverCard } from './Trailer'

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
  const { hover, card } = useHoverCard(item)
  const portrait = img(t.poster_path)
  const land = img(t.backdrop_path || t.poster_path, 'w500')
  // Celular: capa em pé. Computador: imagem deitada com o nome por cima (como na Netflix).
  return (
    <>
    <Link to={`/t/${item.media_type}/${item.tmdb_id}`} className={`poster ${wide ? 'wide' : ''}`} {...hover}>
      {portrait && !wide && <FadeImg className="portrait" src={portrait} alt={t.title} loading="lazy" />}
      {land && <FadeImg className="land" src={land} alt={t.title} loading="lazy" />}
      {!portrait && !land && <div className="noimg">{t.title}</div>}
      <span className="poster-name">{t.title}</span>
      {badge}
      {children}
    </Link>
    {card}
    </>
  )
}

// Fim de uma lista paginada: pede a próxima página pouco antes de a pessoa chegar aqui
export function More({ list, root }) {
  const ref = useRef(null)
  const { more, loading, loadingMore, error, loadMore } = list
  useEffect(() => {
    if (!more || loading || loadingMore || error) return
    // Recriado a cada página: se a nova não preencher a tela, já busca a seguinte
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadMore(), {
      root: root?.current || null,
      rootMargin: root ? '0px 600px' : '800px 0px',
    })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [more, loading, loadingMore, error, loadMore, root])
  if (loading || (!more && !error)) return null
  return (
    <div className="more" ref={ref}>
      {error ? <button className="btn small gray" onClick={loadMore}>Tentar de novo</button> : loadingMore && <Spinner />}
    </div>
  )
}

const rowScroll = new Map() // posição lateral das fileiras, para retomar ao voltar

export function Row({ title, items, loading, wide, render, empty, action, list, id }) {
  const track = useRef(null)
  const [edge, setEdge] = useState({ left: false, right: false })
  const measure = () => {
    const el = track.current
    if (!el) return
    const left = el.scrollLeft > 8
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 8
    setEdge((e) => (e.left === left && e.right === right ? e : { left, right }))
  }
  const count = items?.length || 0
  useLayoutEffect(() => {
    if (id && count && rowScroll.has(id)) track.current.scrollLeft = rowScroll.get(id)
  }, [id, count > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [count, loading])
  const slide = (dir) => track.current.scrollBy({ left: dir * track.current.clientWidth * 0.85, behavior: 'smooth' })

  if (!loading && !count && !empty) return null
  return (
    <section className="row">
      <div className="row-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="row-track">
        <div className="row-scroll" ref={track} onScroll={() => { measure(); if (id && count) rowScroll.set(id, track.current.scrollLeft) }}>
          {loading
            ? Array.from({ length: 6 }, (_, i) => <div key={i} className={`poster skeleton ${wide ? 'wide' : ''}`} />)
            : count
              ? items.map((it, i) => (render ? render(it, i) : <Poster key={`${it.media_type}${it.tmdb_id}`} item={it} wide={wide} />))
              : <p className="muted pad">{empty}</p>}
          {list && !loading && <More list={list} root={track} />}
        </div>
        {edge.left && <button className="row-arrow left" aria-label={`Voltar em ${title}`} onClick={() => slide(-1)}><Icon name="chevronRight" size={36} /></button>}
        {edge.right && <button className="row-arrow right" aria-label={`Ver mais em ${title}`} onClick={() => slide(1)}><Icon name="chevronRight" size={36} /></button>}
      </div>
    </section>
  )
}

// Fileira do TMDB: só começa a carregar quando está chegando na tela, e continua para o lado sem fim
export function TmdbRow({ id, title, load, wide, hide }) {
  const ref = useRef(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '600px 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  const list = usePaged(near ? `row:${id}` : null, load)
  const items = hide ? list.items.filter((r) => !hide(r)) : list.items
  // Se a primeira página veio toda filtrada, segue mostrando o carregamento enquanto busca a próxima
  const starved = near && !list.loading && !items.length && list.more && !list.error
  const { loadMore, loadingMore } = list
  useEffect(() => {
    if (starved && !loadingMore) loadMore()
  }, [starved, loadingMore, loadMore])
  return (
    <div ref={ref}>
      <Row id={id} title={title} items={items} loading={!near || list.loading || starved} wide={wide} list={list}
        empty={list.error && !items.length ? 'Não deu para carregar.' : undefined} />
    </div>
  )
}

export function Grid({ items, loading, render, list }) {
  return (
    <>
      <div className="grid">
        {loading
          ? Array.from({ length: 12 }, (_, i) => <div key={i} className="poster skeleton" />)
          : items.map((it) => (render ? render(it) : <Poster key={`${it.media_type}${it.tmdb_id}`} item={it} />))}
      </div>
      {list && !loading && <More list={list} />}
    </>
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
