import { Component } from 'react'
import { api } from '../lib/api'

// Em vez de deixar a tela preta quando algo quebra, mostra o erro e um jeito de voltar
export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  componentDidCatch(error, info) {
    api.reportError({ message: error?.message || String(error), stack: `${error?.stack || ''}\n--- componentes:${info?.componentStack || ''}` })
  }
  componentDidUpdate(prev) {
    // Mudou de página: tenta de novo
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page center crash">
        <h1>Algo deu errado nesta tela</h1>
        <p className="muted">O erro já foi registrado para correção.</p>
        <pre>{String(this.state.error?.message || this.state.error)}</pre>
        <div className="hero-actions">
          <button className="btn white" onClick={() => history.back()}>Voltar</button>
          <button className="btn gray" onClick={() => location.reload()}>Recarregar</button>
        </div>
      </div>
    )
  }
}
