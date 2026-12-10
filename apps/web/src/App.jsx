import { useEffect, useState } from 'react'
import { api } from './api'
import Account from './Account'
import PersonalExplanation from './PersonalExplanation'
import './App.css'

function shuffle(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function createDeck(cards, category, previousId) {
  const deck = shuffle(cards.filter(card => category === 'Alle emner' || card.category === category))
  if (deck.length > 1 && deck[0].id === previousId) {
    ;[deck[0], deck[1]] = [deck[1], deck[0]]
  }
  return deck
}

export default function App() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let ignore = false
    Promise.all([api('/cards'), api('/auth/me')]).then(([{ cards }, { user }]) => {
      if (!cards?.length) throw new Error('Der er endnu ingen kort i databasen.')
      if (!ignore) setData({ cards, user })
    }).catch(error => { if (!ignore) setError(error.message) })
    return () => { ignore = true }
  }, [])
  if (!data) return <main className="loading-screen"><h1>devcards.</h1>{error ? <><p role="alert">{error}</p><button className="button primary" onClick={() => window.location.reload()}>Prøv igen</button></> : <p role="status">Henter flashcards …</p>}</main>
  return <Study cards={data.cards} user={data.user} onUserChange={user => setData(current => ({ ...current, user }))} />
}

function Study({ cards, user, onUserChange }) {
  const categories = ['Javascript', 'React', 'API', 'Git', 'Typescript'].filter(category => cards.some(card => card.category === category))
  const [category, setCategory] = useState('Alle emner')
  const [deck, setDeck] = useState(() => createDeck(cards, 'Alle emner'))
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [reviewed, setReviewed] = useState(0)
  const card = deck[index]

  function resetAnswer() {
    setRevealed(false)
  }

  function selectCategory(nextCategory) {
    setCategory(nextCategory)
    setDeck(createDeck(cards, nextCategory))
    setIndex(0)
    resetAnswer()
  }

  function nextCard() {
    if (index + 1 < deck.length) {
      setIndex(index + 1)
    } else {
      setDeck(createDeck(cards, category, card.id))
      setIndex(0)
    }
    resetAnswer()
  }

  function reveal() {
    setRevealed(true)
    setReviewed(reviewed + 1)
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="./" aria-label="DevCards startside">
          <span className="brand-icon">{'{ }'}</span> devcards<span className="brand-dot">.</span>
        </a>
        <span className="header-note">Små kort. Stor forståelse.</span>
      </header>

      <main>
        <section className="intro">
          <span className="eyebrow"><span className="status-dot" /> DIN DAGLIGE HJERNEGYMNASTIK</span>
          <h1>Kan du forklare <span>begrebet?</span></h1>
          <p>Træn dit udviklersprog ét flashcard ad gangen.<br />Tænk selv først — og vend kortet, når du er klar.</p>
        </section>

        <section className="workspace" aria-label="Flashcards">
          <Account user={user} onChange={onUserChange} />
          <div className="filter-heading"><h2>Vælg dit fokus</h2><span>{cards.length} begreber at udforske</span></div>
          <div className="filters" aria-label="Filtrer efter emne">
            {['Alle emner', ...categories].map(item => (
              <button key={item} className={category === item ? 'filter active' : 'filter'} aria-pressed={category === item} onClick={() => selectCategory(item)}>{item}</button>
            ))}
          </div>

          <article className="flashcard">
            <div className="card-top"><span className="category-badge">{card.category}</span><span className="card-counter">KORT {index + 1} / {deck.length}</span></div>
            <div className="term-area" aria-live="polite" aria-atomic="true">
              <p className="small-label">HVAD ER …</p>
              <h2>{card.term}</h2>
              <p>Hvordan ville du forklare det til en medstuderende?</p>
            </div>

            <PersonalExplanation key={user?.id ?? 'guest'} cardId={card.id} user={user} />

            {revealed && (
              <section className="explanation" id="explanation" aria-label="Forklaring" tabIndex={0}>
                <h3>Sådan hænger det sammen</h3>
                <p>{card.explanation}</p>
                <span className="small-label">ET KONKRET EKSEMPEL</span>
                <pre><code>{card.example}</code></pre>
                <p className="reflection">Sammenlign med dit eget bud. Hvad fik du med — og hvad var nyt?</p>
              </section>
            )}

            <div className="card-actions">
              <button className="button primary" onClick={reveal} disabled={revealed} aria-expanded={revealed} aria-controls={revealed ? 'explanation' : undefined}>{revealed ? '✓ Forklaring vist' : 'Vis forklaring'} {!revealed && <span>↗</span>}</button>
              <button className="button secondary" onClick={nextCard}>Næste begreb <span>→</span></button>
            </div>
            <span className="sr-only" role="status">{revealed ? `Forklaring: ${card.explanation}` : ''}</span>
          </article>

          <div className="session-info"><span><span className="session-dot" /> {reviewed} {reviewed === 1 ? 'forklaring' : 'forklaringer'} udforsket i denne session</span><span>Blandet rækkefølge · Ingen gentagelser i en runde</span></div>
          <aside className="learning-tip"><span className="tip-icon">✧</span><p><strong>Et lille læringstip</strong> At hente viden frem fra hukommelsen styrker din læring. Prøv at sige dit svar højt, før du ser forklaringen.</p></aside>
        </section>
      </main>
      <footer>Byg forståelse. Ikke bare udenadslære.<span>JavaScript & alt det rundt om.</span></footer>
    </div>
  )
}
