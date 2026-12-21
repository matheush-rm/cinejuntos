import { useIndicator, haptic } from '../lib/motion'

// Seletor com um bloco que desliza até a opção ativa
export default function Segmented({ options, value, onChange, className = '', label, role = 'radiogroup' }) {
  const ref = useIndicator(value)
  const itemRole = role === 'tablist' ? 'tab' : 'radio'
  return (
    <div ref={ref} className={`seg-ind ${className}`} role={role} aria-label={label}>
      {options.map(([k, text]) => (
        <button key={k} type="button" role={itemRole} aria-checked={itemRole === 'radio' ? value === k : undefined}
          aria-selected={itemRole === 'tab' ? value === k : undefined}
          data-active={value === k} className={value === k ? 'on' : ''}
          onClick={() => { if (value !== k) haptic(); onChange(k) }}>
          {text}
        </button>
      ))}
    </div>
  )
}
