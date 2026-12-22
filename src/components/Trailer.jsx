import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api, wantToWatch } from '../lib/api'
import { useApp, useAsync } from '../lib/store'
import { fmtMinutes } from '../lib/stats'
import { haptic } from '../lib/motion'
import { YT_STATE, canAutoplay, cardOpen, createPlayer, loadYouTube, sound, useShared } from '../lib/youtube'
import Icon from './Icon'

// Trailer tocando no lugar da imagem de fundo, sem som até a pessoa ligar.
// Some (e volta a imagem) quando acaba, dá erro, sai da tela ou é pausado.
export function TrailerBackdrop({ videoKey, paused = false, delay = 1500, className = '' }) {
  const box = useRef(null)
  const mount = useRef(null)
  const player = useRef(null) // só recebe o player depois de pronto
  const [visible, setVisible] = useState(false)
  const [playing, setPlaying] = useState(false)
  const soundOn = useShared(sound)
  const want = visible && !paused
  const wantRef = useRef(want)

  useEffect(() => {
    let onScreen = false
    const update = () => setVisible(onScreen && !document.hidden)
    const io = new IntersectionObserver(([e]) => { onScreen = e.intersectionRatio >= 0.35; update() }, { threshold: [0, 0.35] })
    io.observe(box.current)
    document.addEventListener('visibilitychange', update)
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', update) }
  }, [])

  useEffect(() => {
    if (!videoKey || !canAutoplay()) return
    let alive = true
    let yt
    let check
    const host = mount.current
    const start = setTimeout(async () => {
      const YT = await loadYouTube().catch(() => null)
      if (!YT || !alive) return
      yt = createPlayer(YT, host, videoKey, {
        vars: { mute: 1 },
        events: {
          onReady: () => {
            if (!alive) return
            player.current = yt
            yt.getIframe().tabIndex = -1
            if (sound.get()) yt.unMute()
            if (wantRef.current) yt.playVideo()
            // Alguns navegadores não deixam começar com som: toca sem
            check = setTimeout(() => {
              if (!wantRef.current || yt.getPlayerState() === YT_STATE.PLAYING) return
              sound.set(false)
              yt.mute()
              yt.playVideo()
            }, 3000)
          },
          onStateChange: ({ data }) => {
            if (!alive) return
            if (data === YT_STATE.PLAYING) setPlaying(true)
            if (data === YT_STATE.ENDED) { player.current = null; setPlaying(false) }
          },
          onError: () => { if (alive) { player.current = null; setPlaying(false) } },
        },
      })
    }, delay)
    return () => {
      alive = false
      clearTimeout(start)
      clearTimeout(check)
      player.current = null
      setPlaying(false)
      yt?.destroy?.()
      host.replaceChildren()
    }
  }, [videoKey, delay])

  useEffect(() => {
    wantRef.current = want
    if (want) player.current?.playVideo()
    else player.current?.pauseVideo()
  }, [want])

  useEffect(() => {
    if (soundOn) player.current?.unMute()
    else player.current?.mute()
  }, [soundOn])

  const on = playing && want
  return (
    <>
      <div ref={box} className={`trailer-bg ${on ? 'on' : ''} ${className}`} aria-hidden="true"><div className="trailer-fit" ref={mount} /></div>
      {on && (
        <button className="round-btn mute-btn" aria-label={soundOn ? 'Desligar o som do trailer' : 'Ligar o som do trailer'}
          onClick={(e) => { e.preventDefault(); sound.set(!soundOn) }}>
          <Icon name={soundOn ? 'volume' : 'mute'} />
        </button>
      )}
    </>
  )
}

// Só com mouse: parar em cima de uma capa por um instante abre o cartão com o trailer
export function useHoverCard(item) {
  const timer = useRef(null)
  const [rect, setRect] = useState(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    hover: {
      onPointerEnter: (e) => {
        if (e.pointerType !== 'mouse') return
        const el = e.currentTarget
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setRect(el.getBoundingClientRect()), 600)
      },
      onPointerLeave: () => clearTimeout(timer.current),
      onPointerDown: () => clearTimeout(timer.current),
    },
    card: rect && <HoverCard item={item} rect={rect} onClose={() => setRect(null)} />,
  }
}

function HoverCard({ item, rect, onClose }) {
  const { user, group, notify } = useApp()
  const { media_type: type, tmdb_id: id } = item
  const t = item.titles || item
  const { data: d } = useAsync(() => tmdb.details(type, id), [type, id])
  const wl = useAsync(() => (group ? api.getWatchlist(group.id) : []), [group?.id])
  const [added, setAdded] = useState(false)
  const listed = added || (wl.data || []).some((w) => w.media_type === type && w.tmdb_id === id)
  const image = tmdb.img(t.backdrop_path || d?.backdrop_path || t.poster_path, 'w780')
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })

  useEffect(() => {
    const done = () => close.current()
    const onKey = (e) => e.key === 'Escape' && done()
    cardOpen.set(true)
    window.addEventListener('scroll', done, { capture: true, passive: true })
    window.addEventListener('resize', done)
    window.addEventListener('keydown', onKey)
    return () => {
      cardOpen.set(false)
      window.removeEventListener('scroll', done, { capture: true })
      window.removeEventListener('resize', done)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  async function add() {
    if (listed) return
    if (!group) return notify('Crie ou entre em um grupo primeiro')
    haptic()
    try {
      await wantToWatch(group, user.id, item)
      setAdded(true)
      notify(`Adicionado à lista de ${group.name}`)
    } catch (e) {
      notify(e.message)
    }
  }

  // Centralizado na capa, sem sair da tela
  const width = Math.min(400, Math.max(320, rect.width * 1.3))
  const height = (width * 9) / 16 + 130
  const clamp = (v, size, max) => Math.max(12, Math.min(v, max - size - 12))
  const left = clamp(rect.left + rect.width / 2 - width / 2, width, document.documentElement.clientWidth)
  const top = clamp(rect.top + rect.height / 2 - height / 2, height, window.innerHeight)

  return createPortal(
    <div className="hover-card" style={{ width, left, top }} onPointerLeave={onClose}>
      <div className="hover-card-media" style={{ backgroundImage: image ? `url(${image})` : undefined }}>
        <TrailerBackdrop videoKey={d?.trailer?.key} delay={0} className="small" />
        <Link className="hover-card-link" to={`/t/${type}/${id}`} aria-label={t.title} />
        <strong className="hover-card-name">{t.title}</strong>
      </div>
      <div className="hover-card-body">
        <div className="hover-card-actions">
          {d?.trailer && <Link className="round-btn play-round" to={`/trailer/${type}/${id}`} aria-label="Assistir ao trailer" data-tip="Assistir ao trailer"><Icon name="play" /></Link>}
          <button className={`round-btn morph ${listed ? 'on' : ''}`} onClick={add} aria-label={listed ? 'Na lista do grupo' : 'Adicionar à lista do grupo'} data-tip={listed ? 'Na lista do grupo' : 'Adicionar à lista do grupo'}>
            <Icon name="plus" className="m-a" /><Icon name="check" className="m-b" />
          </button>
          <Link className="round-btn more-info" to={`/t/${type}/${id}`} aria-label="Mais informações" data-tip="Mais informações"><Icon name="chevron" /></Link>
        </div>
        {d && (
          <>
            <div className="meta">
              {d.vote_average > 0 && <span className="match">{Math.round(d.vote_average * 10)}% relevante</span>}
              <span>{d.year}</span>
              <span>{type === 'movie' ? fmtMinutes(d.runtime) : `${d.seasons} ${d.seasons === 1 ? 'temporada' : 'temporadas'}`}</span>
            </div>
            <div className="hover-card-genres">{d.genres.slice(0, 3).join(' • ')}</div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
