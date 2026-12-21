import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api, ensureTitle } from '../lib/api'
import { useApp } from '../lib/store'
import { Avatar } from '../components/ui'
import { LISTA_INICIAL } from '../data/listaInicial'

const SECTIONS = [
  { key: 'quero_ver', type: 'movie', label: 'Filmes que queremos ver', status: 'quero_ver' },
  { key: 'assistido', type: 'movie', label: 'Filmes que já vimos', status: 'assistido' },
  { key: 'series', type: 'tv', label: 'Séries que já vimos', status: 'assistido' },
]

// "Título (2001)" -> { query: 'Título', year: 2001 }
function parse(line) {
  const m = line.match(/^(.*?)\s*\((\d{4})\)\s*$/)
  return m ? { query: m[1].trim(), year: Number(m[2]) } : { query: line.trim(), year: null }
}

// Executa tarefas com no máximo N ao mesmo tempo
async function pool(items, n, fn, onStep) {
  let i = 0, done = 0
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const idx = i++
      await fn(items[idx], idx)
      onStep?.(++done)
    }
  }))
}

export default function Import() {
  const { user, members, notify } = useApp()
  const [texts, setTexts] = useState({ quero_ver: '', assistido: '', series: '' })
  const [step, setStep] = useState('edit') // edit | searching | review | importing | done
  const [rows, setRows] = useState([])
  const [progress, setProgress] = useState(0)
  const [who, setWho] = useState(members.map((m) => m.id))
  const [errors, setErrors] = useState([])

  async function search() {
    const lines = []
    const seen = new Set()
    for (const s of SECTIONS)
      for (const raw of texts[s.key].split('\n')) {
        const line = raw.replace(/^[-*•\s]+/, '').trim()
        if (!line) continue
        const k = `${s.type}:${line.toLowerCase()}`
        if (seen.has(k)) continue
        seen.add(k)
        lines.push({ line, ...parse(line), type: s.type, status: s.status, section: s.key })
      }
    if (!lines.length) return notify('Escreva pelo menos um título')
    setStep('searching')
    setProgress(0)
    const out = lines.map((l) => ({ ...l, results: [], pick: 0 }))
    await pool(lines, 4, async (l, idx) => {
      try {
        out[idx].results = (await tmdb.searchTyped(l.type, l.query, l.year)).slice(0, 6)
      } catch {
        out[idx].results = []
      }
      if (!out[idx].results.length) out[idx].pick = -1
    }, setProgress)
    // Mesmo título encontrado duas vezes: "assistido" vence "quero ver"
    const byId = new Map()
    for (const r of out) {
      const t = r.results[r.pick]
      if (!t) continue
      const k = `${t.media_type}:${t.tmdb_id}`
      const prev = byId.get(k)
      if (prev && prev.status === 'assistido') r.pick = -1
      else {
        if (prev) prev.pick = -1
        byId.set(k, r)
      }
    }
    setRows(out)
    setStep('review')
  }

  async function runImport() {
    const chosen = rows.filter((r) => r.pick >= 0 && r.results[r.pick])
    if (!who.length) return notify('Escolha para quem importar')
    setStep('importing')
    setProgress(0)
    const errs = []
    await pool(chosen, 3, async (r) => {
      const t = r.results[r.pick]
      try {
        await ensureTitle(t.media_type, t.tmdb_id)
        await api.setEntries(t.media_type, t.tmdb_id, r.status, who)
      } catch (e) {
        errs.push(`${t.title}: ${e.message}`)
      }
    }, setProgress)
    setErrors(errs)
    setStep('done')
  }

  const setPick = (i, pick) => setRows(rows.map((r, j) => (j === i ? { ...r, pick } : r)))
  const total = rows.filter((r) => r.pick >= 0).length
  const missing = rows.filter((r) => !r.results.length)

  return (
    <div className="page import">
      <h1 className="section-title">Importar lista</h1>

      {step === 'edit' && (
        <>
          <p className="muted">Um título por linha. Se quiser acertar a versão, coloque o ano entre parênteses: <em>Mulan (1998)</em>. Depois você confere cada resultado antes de salvar.</p>
          <button className="btn gray small" onClick={() => setTexts(LISTA_INICIAL)}>Usar a lista do Matheus e da Larissa</button>
          {SECTIONS.map((s) => (
            <label key={s.key} className="import-field">
              <span className="label">{s.label} <span className="muted">({texts[s.key].split('\n').filter((l) => l.trim()).length})</span></span>
              <textarea rows={6} value={texts[s.key]} onChange={(e) => setTexts({ ...texts, [s.key]: e.target.value })} />
            </label>
          ))}
          <button className="btn red block" onClick={search}>Buscar no TMDB</button>
        </>
      )}

      {(step === 'searching' || step === 'importing') && (
        <div className="card center">
          <p>{step === 'searching' ? 'Procurando os títulos…' : 'Salvando na lista…'}</p>
          <div className="bar"><i style={{ width: `${(progress / Math.max(1, step === 'searching' ? rows.length || progress : total)) * 100}%` }} /></div>
          <p className="muted small">{progress} prontos</p>
        </div>
      )}

      {step === 'review' && (
        <>
          <p className="muted">
            Confira os resultados. Toque num pôster para trocar a versão, ou em <strong>Pular</strong>.
            {missing.length > 0 && ` ${missing.length} não foram encontrados (estão no fim da lista).`}
          </p>
          <div className="card">
            <span className="label">Marcar na lista de</span>
            <div className="who-pick">
              {members.map((m) => {
                const on = who.includes(m.id)
                return (
                  <button type="button" key={m.id} className={`who-opt ${on ? 'on' : ''}`} onClick={() => setWho(on ? who.filter((x) => x !== m.id) : [...who, m.id])}>
                    <Avatar p={m} size={40} />
                    <span>{m.id === user.id ? 'Eu' : m.username}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <ul className="import-list">
            {[...rows.map((r, i) => [r, i])].sort((a, b) => (b[0].results.length ? 1 : 0) - (a[0].results.length ? 1 : 0)).map(([r, i]) => (
              <li key={i} className={r.pick < 0 ? 'skipped' : ''}>
                <div className="import-head">
                  <span className={`pill`} style={{ '--c': r.status === 'assistido' ? '#0071eb' : '#a3a3a3' }}>{r.status === 'assistido' ? 'Assistido' : 'Quero ver'}</span>
                  <span className="small">{r.line}</span>
                  {r.results.length > 0 && (
                    <button className="link small" onClick={() => setPick(i, r.pick < 0 ? 0 : -1)}>{r.pick < 0 ? 'Incluir' : 'Pular'}</button>
                  )}
                </div>
                {r.results.length ? (
                  <div className="import-options">
                    {r.results.map((t, k) => (
                      <button key={t.tmdb_id} className={`import-opt ${r.pick === k ? 'on' : ''}`} onClick={() => setPick(i, k)} title={t.title}>
                        {t.poster_path ? <img src={tmdb.img(t.poster_path, 'w154')} alt="" loading="lazy" /> : <div className="noimg">{t.title}</div>}
                        <span>{t.title} <span className="muted">{t.year || ''}</span></span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="muted small">Não achei. Volte e escreva o nome de outro jeito, ou adicione depois pela busca.</p>
                )}
              </li>
            ))}
          </ul>
          <div className="import-bar">
            <button className="btn ghost" onClick={() => setStep('edit')}>Voltar</button>
            <button className="btn red" onClick={runImport} disabled={!total}>Salvar {total} títulos</button>
          </div>
        </>
      )}

      {step === 'done' && (
        <div className="card center">
          <h2>Lista importada</h2>
          <p>{progress - errors.length} títulos salvos na lista de {who.length === 1 ? 'uma pessoa' : `${who.length} pessoas`}.</p>
          {errors.length > 0 && <details><summary className="err">{errors.length} deram erro</summary><ul className="small">{errors.map((e) => <li key={e}>{e}</li>)}</ul></details>}
          <p className="muted small">Agora deem as notas de cada um na página do filme. O tempo juntos começa a contar a partir das próximas sessões registradas.</p>
          <div className="hero-actions" style={{ justifyContent: 'center' }}>
            <Link className="btn white" to="/grupo">Ver estatísticas</Link>
            <Link className="btn gray" to="/lista">Minha lista</Link>
          </div>
        </div>
      )}
    </div>
  )
}
