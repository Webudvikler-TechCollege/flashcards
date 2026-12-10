import { useState } from 'react'
import { api } from './api'
import './Account.css'

export default function Account({ user, onChange }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await api(`/auth/${user ? 'logout' : mode}`, { method: 'POST', body: user ? {} : { email, password } })
      onChange(result.user ?? null)
      setPassword('')
    } catch (error) {
      setError(error.message)
    } finally { setBusy(false) }
  }

  return (
    <section className="account-panel" aria-label="Din konto">
      {user ? <form onSubmit={submit} className="account-session"><span>Logget ind som <strong>{user.email}</strong></span><button className="filter" disabled={busy}>Log ud</button></form> : <>
        <h2>{mode === 'login' ? 'Gem dine egne forklaringer' : 'Opret din elevkonto'}</h2>
        <p>Du kan øve uden login. Med en konto kan du gemme og genfinde dine personlige forklaringer.</p>
        <form className="account-form" onSubmit={submit}>
          <label>E-mail<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={busy} /></label>
          <label>Adgangskode<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={10} maxLength={128} placeholder="Mindst 10 tegn" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /></label>
          <button className="button primary" disabled={busy}>{busy ? 'Vent …' : mode === 'login' ? 'Log ind' : 'Opret konto'}</button>
        </form>
        <button className="text-button" disabled={busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{mode === 'login' ? 'Ny her? Opret en konto' : 'Har du en konto? Log ind'}</button>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
