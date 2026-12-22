import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as tmdb from '../lib/tmdb'
import { api, clearIfAllSeen, ensureTitle } from '../lib/api'
import { useApp } from '../lib/store'
import { Avatar } from '../components/ui'
import Icon from '../components/Icon'
import Segmented from '../components/Segmented'
import { LISTA_INICIAL } from '../data/listaInicial'

const SECTIONS = [
  { key: 'quero_ver', type: 'movie', label: 'Queremos ver', hint: 'Filmes que ainda vão assistir', status: 'quero_ver' },
  { key: 'assistido', type: 'movie', label: 'Já vimos', hint: 'Filmes que já assistiram', status: 'assistido' },
  { key: 'series', type: 'tv', label: 'Séries', hint: 'Séries que já assistiram', status: 'assistido' },
]
const countLines = (t) => t.split('\n').filter((l) => l.trim()).length
const STEPS = [['edit', 'Escrever'], ['review', 'Conferir'], ['done', 'Salvar']]

function Steps({ step }) {
  const idx = { edit: 0, searching: 0, review: 1, importing: 2, done: 3 }[step]
  return (
    <ol className="steps">
      {STEPS.map(([k, label], i) => (
        <li key={k} className={i < idx ? 'done' : i === idx ? 'on' : ''}>
          <span className="step-n">{i < idx ? <Icon name="check" size={14} /> : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  )
}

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
  const { user, group, members, notify } = useApp()
  const [texts, setTexts] = useState({ quero_ver: '', assistido: '', series: '' })
  const [step, setStep] = useState('edit') // edit | searching | review | importing | done
  const [rows, setRows] = useState([])
  const [progress, setProgress] = useState(0)
  const [who, setWho] = useState(members.map((m) => m.id))
  const [errors, setErrors] = useState([])
  const [section, setSection] = useState('quero_ver')
  const totalLines = SECTIONS.reduce((n, sec) => n + countLines(texts[sec.key]), 0)
  const presetLines = SECTIONS.reduce((n, sec) => n + countLines(LISTA_INICIAL[sec.key]), 0)
  const usingPreset = SECTIONS.every((sec) => texts[sec.key] === LISTA_INICIAL[sec.key])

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
        // Mesma regra do resto do app: "queremos ver" entra na lista do grupo, e o que todos já viram sai
        if (group && r.status === 'quero_ver') await api.addToWatchlist(group.id, t.media_type, t.tmdb_id)
        await clearIfAllSeen(group, t.media_type, t.tmdb_id)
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
      <Steps step={step} />

      {step === 'edit' && (
        <>
          <div className={`preset ${usingPreset ? 'on' : ''}`}>
            <div className="preset-avatars">{members.slice(0, 3).map((m) => <Avatar key={m.id} p={m} size={36} />)}</div>
            <div className="preset-text">
              <strong>Lista do Matheus e da Larissa</strong>
              <span className="muted small">{presetLines} títulos já organizados, com sequências separadas e nomes em português</span>
            </div>
            <button className={`btn small ${usingPreset ? 'gray' : 'white'}`} onClick={() => setTexts(LISTA_INICIAL)} disabled={usingPreset}>
              {usingPreset ? <><Icon name="check" size={18} /> Carregada</> : 'Carregar'}
            </button>
          </div>

          <span className="label">Escolha a lista que vai preencher</span>
          <Segmented role="tablist" className="status-seg import-tabs" label="Lista que vai preencher" value={section} onChange={setSection}
            options={SECTIONS.map((sec) => [sec.key, <>{sec.label} <span className="tab-count">{countLines(texts[sec.key])}</span></>])} />
          {SECTIONS.filter((sec) => sec.key === section).map((sec) => (
            <div key={sec.key} className="import-editor">
              <label className="label first" htmlFor={`txt-${sec.key}`}>{sec.hint}: um por linha</label>
              <textarea id={`txt-${sec.key}`} rows={12} spellCheck={false} value={texts[sec.key]}
                placeholder={sec.type === 'tv' ? 'Breaking Bad\nThe Boys (2019)' : 'Interestelar\nMulan (1998)'}
                onChange={(e) => setTexts({ ...texts, [sec.key]: e.target.value })} />
              <p className="muted small">Dica: o ano entre parênteses ajuda a achar a versão certa, como em <em>Mulan (1998)</em>. Você confere tudo antes de salvar.</p>
            </div>
          ))}

          <div className="import-bar">
            <span className="muted small">{totalLines} {totalLines === 1 ? 'título' : 'títulos'}</span>
            <button className="btn red" onClick={search} disabled={!totalLines}><Icon name="search" size={20} /> Buscar no TMDB</button>
          </div>
        </>
      )}

      {(step === 'searching' || step === 'importing') && (
        <div className="import-progress">
          <div className="big-number">{Math.round((progress / Math.max(1, step === 'searching' ? totalLines : total)) * 100)}%</div>
          <p>{step === 'searching' ? 'Procurando cada título no TMDB' : 'Salvando nas listas'}</p>
          <div className="bar"><i style={{ width: `${(progress / Math.max(1, step === 'searching' ? totalLines : total)) * 100}%` }} /></div>
          <p className="muted small">{progress} de {step === 'searching' ? totalLines : total}</p>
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
        <div className="import-done">
          <span className="done-check"><Icon name="check" size={40} /></span>
          <h2>Lista importada</h2>
          <div className="summary">
            <div><strong>{progress - errors.length}</strong><span>títulos salvos</span></div>
            <div><strong>{who.length}</strong><span>{who.length === 1 ? 'pessoa' : 'pessoas'}</span></div>
            <div><strong>{rows.filter((r) => !r.results.length).length}</strong><span>não encontrados</span></div>
          </div>
          {errors.length > 0 && <details><summary className="err">{errors.length} deram erro</summary><ul className="small">{errors.map((e) => <li key={e}>{e}</li>)}</ul></details>}
          <p className="muted small">Agora cada um pode dar as notas na página do filme. O tempo juntos começa a contar a partir das próximas sessões.</p>
          <div className="hero-actions">
            <Link className="btn white" to="/lista">Ver minha lista</Link>
            <Link className="btn gray" to="/grupo">Estatísticas</Link>
          </div>
        </div>
      )}
    </div>
  )
}
