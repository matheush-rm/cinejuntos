import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { useAsync } from '../lib/store'
import { YT_STATE, createPlayer, loadYouTube } from '../lib/youtube'
import { Spinner } from '../components/ui'
import Icon from '../components/Icon'

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const SEEK = 10

// Tela cheia do trailer, com controles próprios por cima do player do YouTube
export default function Watch() {
  const { type, id } = useParams()
  const nav = useNavigate()
  const location = useLocation()
  const info = useAsync(() => tmdb.details(type, Number(id)), [type, id])
  const d = info.data
  const video = d?.trailer

  const root = useRef(null)
  const mount = useRef(null)
  const player = useRef(null)
  const pointer = useRef('mouse')
  const idleTimer = useRef(null)
  const [round, setRound] = useState(0) // "tentar de novo" recria o player
  const [state, setState] = useState(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(100)
  const [muted, setMuted] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [error, setError] = useState(null)
  const [idle, setIdle] = useState(false)
  const [full, setFull] = useState(false)

  const playing = state === YT_STATE.PLAYING || state === YT_STATE.BUFFERING
  const ended = state === YT_STATE.ENDED

  // Abriu direto pelo link: não há tela anterior no app, então vai para a página do título
  const back = useCallback(() => {
    if (location.key === 'default') nav(`/t/${type}/${id}`, { replace: true })
    else nav(-1)
  }, [location.key, nav, type, id])

  const wake = useCallback(() => {
    setIdle(false)
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setIdle(true), 3000)
  }, [])

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    const onFull = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFull)
    wake()
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('fullscreenchange', onFull)
      clearTimeout(idleTimer.current)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [wake])

  useEffect(() => {
    if (!video) return
    let alive = true
    let yt
    let check
    let poll
    const host = mount.current
    loadYouTube().then((YT) => {
      if (!alive) return
      yt = createPlayer(YT, host, video.key, {
        // Trailer em outro idioma: pede a legenda em português, quando existir
        vars: { autoplay: 1, cc_lang_pref: 'pt', ...(video.lang === 'pt' ? {} : { cc_load_policy: 1 }) },
        events: {
          onReady: () => {
            if (!alive) return
            player.current = yt
            yt.getIframe().tabIndex = -1
            setMuted(yt.isMuted())
            setVolume(yt.getVolume())
            yt.playVideo()
            poll = setInterval(() => {
              setTime(yt.getCurrentTime() || 0)
              setDuration(yt.getDuration() || 0)
            }, 250)
            // Navegador não deixou começar com som: o toque precisa chegar no próprio player
            check = setTimeout(() => {
              if (![YT_STATE.PLAYING, YT_STATE.BUFFERING, YT_STATE.PAUSED].includes(yt.getPlayerState())) setBlocked(true)
            }, 4000)
          },
          onAutoplayBlocked: () => alive && setBlocked(true),
          onStateChange: ({ data }) => {
            if (!alive) return
            setState(data)
            if (data === YT_STATE.PLAYING) setBlocked(false)
          },
          onError: () => alive && setError('Este trailer não pode ser exibido aqui.'),
        },
      })
    }).catch((e) => alive && setError(e.message))
    return () => {
      alive = false
      clearTimeout(check)
      clearInterval(poll)
      player.current = null
      yt?.destroy?.()
      host.replaceChildren()
    }
  }, [video, round])

  const toggle = useCallback(() => {
    if (playing) player.current?.pauseVideo()
    else player.current?.playVideo()
  }, [playing])

  const seek = useCallback((to) => {
    const p = player.current
    if (!p) return
    const t = Math.max(0, Math.min(to, p.getDuration() || 0))
    p.seekTo(t, true)
    setTime(t)
  }, [])
  const skip = useCallback((s) => seek((player.current?.getCurrentTime() || 0) + s), [seek])

  const toggleMute = useCallback(() => {
    const p = player.current
    if (!p) return
    if (muted) {
      p.unMute()
      if (!volume) { p.setVolume(50); setVolume(50) }
    } else p.mute()
    setMuted(!muted)
  }, [muted, volume])

  const changeVolume = (v) => {
    const p = player.current
    if (!p) return
    p.setVolume(v)
    if (v) p.unMute()
    else p.mute()
    setVolume(v)
    setMuted(!v)
  }

  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else root.current.requestFullscreen?.().catch(() => {})
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      wake()
      const tag = e.target.tagName
      if (e.key === 'Escape') return back()
      if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); toggle() }
      if (e.key === 'ArrowLeft' && tag !== 'INPUT') skip(-SEEK)
      if (e.key === 'ArrowRight' && tag !== 'INPUT') skip(SEEK)
      if (e.key === 'f') toggleFull()
      if (e.key === 'm') toggleMute()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wake, back, toggle, skip, toggleFull, toggleMute])

  const problem = info.error ? 'Não deu para carregar este título.' : d && !video ? 'Este título ainda não tem trailer.' : error
  const still = problem || ended
  const hidden = idle && playing
  const silent = muted || !volume

  return (
    <div className={`watch ${hidden ? 'idle' : ''}`} ref={root} onPointerMove={wake} onPointerDown={(e) => { pointer.current = e.pointerType }}>
      <div className="watch-video" ref={mount} />
      {!blocked && (
        <div className="watch-shield" onDoubleClick={() => pointer.current === 'mouse' && toggleFull()}
          onClick={() => {
            if (pointer.current === 'mouse') toggle()
            else if (hidden) wake()
            else setIdle(true)
          }} />
      )}
      {!problem && !blocked && (state === null || state === -1 || state === YT_STATE.BUFFERING) && <div className="watch-loading"><Spinner /></div>}

      {still && (
        <div className="watch-end" style={{ backgroundImage: d?.backdrop_path ? `url(${tmdb.img(d.backdrop_path, 'w1280')})` : undefined }}>
          <div className="watch-end-body">
            <h1>{d?.title}</h1>
            {problem && <p>{problem}</p>}
            <div className="hero-actions">
              {ended && !problem && <button className="btn white" onClick={() => { seek(0); player.current?.playVideo() }}><Icon name="replay" /> Ver de novo</button>}
              {error && <button className="btn white" onClick={() => { setError(null); setState(null); setRound((r) => r + 1) }}><Icon name="replay" /> Tentar de novo</button>}
              {error && video && <a className="btn gray" href={`https://www.youtube.com/watch?v=${video.key}`} target="_blank" rel="noreferrer">Abrir no YouTube</a>}
              {!error && <button className="btn gray" onClick={() => nav(`/t/${type}/${id}`, { replace: true })}><Icon name="info" /> Ver detalhes</button>}
            </div>
          </div>
        </div>
      )}

      <div className="watch-top watch-ui">
        <button className="watch-btn" onClick={back} aria-label="Voltar"><Icon name="back" size={32} /></button>
        {blocked && <span>Toque no vídeo para começar</span>}
      </div>

      {!still && !blocked && (
        <>
          <div className="watch-center watch-ui">
            <SkipButton dir={-1} onClick={() => skip(-SEEK)} />
            <button className="watch-btn" onClick={toggle} aria-label={playing ? 'Pausar' : 'Tocar'}><Icon name={playing ? 'pause' : 'play'} size={56} /></button>
            <SkipButton dir={1} onClick={() => skip(SEEK)} />
          </div>
          <div className="watch-bottom watch-ui">
            <div className="watch-progress">
              <input type="range" className="watch-range" aria-label="Posição no trailer" aria-valuetext={`${clock(time)} de ${clock(duration)}`}
                min={0} max={duration || 1} step={0.1} value={Math.min(time, duration || 1)}
                style={{ '--p': `${duration ? (time / duration) * 100 : 0}%` }} onChange={(e) => seek(Number(e.target.value))} />
              <span>{clock(Math.max(0, duration - time))}</span>
            </div>
            <div className="watch-bar">
              <div className="watch-group">
                <button className="watch-btn only-wide" onClick={toggle} aria-label={playing ? 'Pausar' : 'Tocar'}><Icon name={playing ? 'pause' : 'play'} size={36} /></button>
                <span className="only-wide"><SkipButton dir={-1} onClick={() => skip(-SEEK)} /></span>
                <span className="only-wide"><SkipButton dir={1} onClick={() => skip(SEEK)} /></span>
                <button className="watch-btn" onClick={toggleMute} aria-label={silent ? 'Ligar o som' : 'Desligar o som'}><Icon name={silent ? 'mute' : 'volume'} size={32} /></button>
                <input type="range" className="watch-range volume only-wide" aria-label="Volume" min={0} max={100} value={silent ? 0 : volume}
                  style={{ '--p': `${silent ? 0 : volume}%` }} onChange={(e) => changeVolume(Number(e.target.value))} />
              </div>
              <div className="watch-name"><strong>{d?.title}</strong> <span>Trailer</span></div>
              <div className="watch-group end">
                {document.fullscreenEnabled && <button className="watch-btn" onClick={toggleFull} aria-label={full ? 'Sair da tela cheia' : 'Tela cheia'}><Icon name={full ? 'fullscreenExit' : 'fullscreen'} size={34} /></button>}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function SkipButton({ dir, onClick }) {
  return (
    <button className={`watch-btn skip ${dir > 0 ? 'fwd' : ''}`} onClick={onClick} aria-label={dir > 0 ? `Avançar ${SEEK} segundos` : `Voltar ${SEEK} segundos`}>
      <Icon name="replay" size={36} /><span>{SEEK}</span>
    </button>
  )
}
