import { useState } from 'react'
import { api } from '../lib/api'
import { DEMO } from '../lib/config'
import { useApp } from '../lib/store'

export default function Login() {
  const { invite } = useApp()
  const [mode, setMode] = useState(invite ? 'criar' : 'entrar')
  const [form, setForm] = useState({ email: '', password: '', username: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'entrar') await api.signIn(form)
      else {
        const r = await api.signUp(form)
        if (r.needsConfirmation) setMsg({ ok: true, text: 'Conta criada! Confirme pelo link que enviamos para o seu email e depois entre.' })
      }
    } catch (err) {
      setMsg({ text: traduz(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <div className="login-bg" />
      <header className="login-top"><span className="logo">CINE<span>JUNTOS</span></span></header>
      <form className="login-card" onSubmit={submit}>
        <h1>{mode === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
        {invite
          ? <p className="ok small">Você foi convidado(a) para um grupo! Crie sua conta (ou entre) e já cai direto nele.</p>
          : <p className="muted small">A lista de filmes e séries de vocês, juntos.</p>}
        {mode === 'criar' && (
          <input placeholder="Como quer ser chamado(a)" value={form.username} onChange={set('username')} required maxLength={30} />
        )}
        <input type="email" placeholder="Email" value={form.email} onChange={set('email')} required autoComplete="email" />
        <input type="password" placeholder="Senha (mín. 6 caracteres)" value={form.password} onChange={set('password')} required minLength={6}
          autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} />
        {msg && <p className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}
        <button className="btn red block" disabled={busy}>{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        <p className="muted">
          {mode === 'entrar' ? 'Novo por aqui? ' : 'Já tem conta? '}
          <button type="button" className="link" onClick={() => setMode(mode === 'entrar' ? 'criar' : 'entrar')}>
            {mode === 'entrar' ? 'Crie sua conta.' : 'Entre.'}
          </button>
        </p>
        {DEMO && (
          <p className="demo-note">
            Modo demo: os dados ficam só neste navegador e você já ganha um(a) parceiro(a) fictício(a) para testar.
            Configure o Supabase para usar de verdade (veja o README).
          </p>
        )}
      </form>
    </div>
  )
}

function traduz(err) {
  const m = err?.message || ''
  // Limite de envio de emails do Supabase (o servidor de email padrão manda só alguns por hora
  // para o projeto inteiro). Não é culpa de quem tentou, então a mensagem não fala em "tentativas".
  if (err?.code === 'over_email_send_rate_limit' || /email rate limit/i.test(m))
    return 'Não consegui enviar o email de confirmação agora porque o limite de emails do app foi atingido. Tente de novo daqui a uma hora.'
  if (/Invalid login/i.test(m)) return 'Email ou senha incorretos.'
  if (/Email not confirmed/i.test(m)) return 'Confirme seu email antes de entrar (veja sua caixa de entrada).'
  if (/already registered/i.test(m)) return 'Esse email já tem conta. Entre.'
  if (err?.status === 429 || /rate limit/i.test(m)) return 'Muitas tentativas. Espere um pouco e tente de novo.'
  return m || 'Algo deu errado. Tente de novo.'
}
