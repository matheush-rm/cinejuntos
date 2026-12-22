import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { img } from '../lib/tmdb'
import { STATUS } from '../lib/stats'
import { useApp } from '../lib/store'
import Icon from './Icon'
import { FadeImg } from '../lib/motion'
import { usePaged } from '../lib/paged'
import { useCarousel } from '../lib/carousel'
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
export function More({ list }) {
  const ref = useRef(null)
  const { more, loading, loadingMore, error, loadMore } = list
  useEffect(() => {
    if (!more || loading || loadingMore || error) return
    // Recriado a cada página: se a nova não preencher a tela, já busca a seguinte
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadMore(), {
      rootMargin: '800px 0px',
    })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [more, loading, loadingMore, error, loadMore])
  if (loading || (!more && !error)) return null
  return (
    <div className="more" ref={ref}>
      {error ? <button className="btn small gray" onClick={loadMore}>Tentar de novo</button> : loadingMore && <Spinner />}
    </div>
  )
}

// Cópia de uma capa nas pontas da fileira: só para os olhos e o mouse, fora do teclado e do leitor de tela
const Clone = ({ side, wide, children }) => (
  <div className={`slot clone ${side} ${wide ? 'wide' : ''}`} aria-hidden="true" ref={(el) => el?.querySelectorAll('a, button').forEach((x) => { x.tabIndex = -1 })}>
    {children}
  </div>
)

export function Row({ title, items, loading, wide, render, empty, action, id }) {
  const count = loading ? 0 : items?.length || 0
  const { track, clones, moved, slide } = useCarousel(id, count)

  if (!loading && !count && !empty) return null
  const card = (it, i) => (render ? render(it, i) : <Poster item={it} wide={wide} />)
  return (
    <section className="row">
      <div className="row-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="row-track">
        <div className={`row-scroll ${moved ? '' : 'fresh'}`} {...track}>
          {loading && Array.from({ length: 6 }, (_, i) => <div key={i} className={`poster skeleton ${wide ? 'wide' : ''}`} />)}
          {!loading && !count && <div className="muted pad">{empty}</div>}
          {clones > 0 && items.slice(-clones).map((it, i) => <Clone key={`antes${i}`} side="before" wide={wide}>{card(it, count - clones + i)}</Clone>)}
          {count > 0 && items.map((it, i) => <div key={`${it.media_type}${it.tmdb_id}`} className={`slot ${wide ? 'wide' : ''}`}>{card(it, i)}</div>)}
          {clones > 0 && items.slice(0, clones).map((it, i) => <Clone key={`depois${i}`} side="after" wide={wide}>{card(it, i)}</Clone>)}
        </div>
        {clones > 0 && moved && <button className="row-arrow left" aria-label={`Voltar em ${title}`} onClick={() => slide(-1)}><Icon name="chevronRight" size={36} /></button>}
        {clones > 0 && <button className="row-arrow right" aria-label={`Ver mais em ${title}`} onClick={() => slide(1)}><Icon name="chevronRight" size={36} /></button>}
      </div>
    </section>
  )
}

// Páginas do TMDB (20 títulos cada) que formam a fileira. Popularidade e "em alta" o TMDB já renova.
// Nas listas que quase não mudam (daily), o app troca as páginas a cada dia, num ciclo de 3 dias:
// uma entre as 3 primeiras, com os mais conhecidos na frente, e outra entre as 3 seguintes.
function rowPages(daily) {
  if (!daily) return [1, 2]
  const now = new Date()
  const turn = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5) % 3
  return [1 + turn, 4 + turn]
}

// Fileira do TMDB: só começa a carregar quando está chegando na tela
export function TmdbRow({ id, title, load, wide, hide, daily }) {
  const ref = useRef(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: '600px 0px' })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  const list = usePaged(near ? `row:${id}` : null, async () => {
    const [first, second] = rowPages(daily)
    // Se só a segunda metade falhar, a fileira aparece menor
    const got = await Promise.all([load(first), load(second).catch(() => ({ items: [] }))])
    return { items: got.flatMap((r) => r.items), more: false }
  })
  const items = hide ? list.items.filter((r) => !hide(r)) : list.items
  return (
    <div ref={ref}>
      <Row id={id} title={title} items={items} loading={!near || list.loading} wide={wide}
        empty={list.error && <>Não deu para carregar. <button className="link" onClick={list.loadMore}>Tentar de novo</button></>} />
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
