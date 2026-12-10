import { useEffect, useState } from 'react'
import { api } from './api'

export default function PersonalExplanation({ cardId, user }) {
  const [saved, setSaved] = useState({})
  const [drafts, setDrafts] = useState({})
  const [loaded, setLoaded] = useState(!user)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [attempt, setAttempt] = useState(0)
  const answer = drafts[cardId] ?? saved[cardId] ?? ''
  const dirty = Object.keys(drafts).some(id => drafts[id] !== (saved[id] ?? ''))

  useEffect(() => {
    if (!user) return
    let ignore = false
    api('/explanations').then(({ explanations }) => {
      if (ignore) return
      setSaved(Object.fromEntries(explanations.map(item => [item.cardId, item.text])))
      setLoaded(true)
      setError('')
    }).catch(error => { if (!ignore) setError(error.message) })
    return () => { ignore = true }
  }, [user, attempt])

  useEffect(() => {
    if (!dirty) return
    function warn(event) { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function save() {
    const id = cardId
    const text = answer
    setSaving(true)
    setError('')
    setMessage('')
    try {
      await api(`/explanations/${encodeURIComponent(id)}`, { method: 'PUT', body: { text } })
      setSaved(current => ({ ...current, [id]: text }))
      setMessage('Forklaringen er gemt på din konto.')
    } catch (error) { setError(error.message) }
    finally { setSaving(false) }
  }

  return <div className="answer-area">
    <label htmlFor="own-answer">Din egen forklaring <span>(valgfrit)</span></label>
    <textarea id="own-answer" value={answer} maxLength={10000} disabled={!loaded || saving} onChange={event => { setDrafts(current => ({ ...current, [cardId]: event.target.value })); setMessage('') }} placeholder={loaded ? 'Jeg vil forklare det som …' : 'Henter dine forklaringer …'} rows={4} />
    <p className="privacy-note">{user ? 'Privat for din konto. Tryk Gem for at gemme i databasen. Kladder bevares ved kortskift, men ikke ved logout.' : 'Log ind for at gemme. Uden login findes dit bud kun i denne åbne side.'}</p>
    {user && loaded && <div className="save-row"><button className="button secondary" onClick={save} disabled={saving || answer === (saved[cardId] ?? '')}>{saving ? 'Gemmer …' : 'Gem min forklaring'}</button><span>{answer !== (saved[cardId] ?? '') ? 'Ikke gemt' : saved[cardId] !== undefined ? '✓ Gemt' : ''}</span></div>}
    {error && <p className="error" role="alert">{error} {!loaded && <button className="filter" onClick={() => setAttempt(attempt + 1)}>Prøv igen</button>}</p>}
    <span className="sr-only" role="status">{message}</span>
  </div>
}
