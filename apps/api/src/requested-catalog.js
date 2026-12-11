import { createHash } from 'node:crypto'
import terms from '../data/requested-terms.json' with { type: 'json' }
import originals from '../data/flashcards.json' with { type: 'json' }
import expanded from '../data/flashcards-expanded.json' with { type: 'json' }
import originalExplanations from '../data/explanations-da-lix20.json' with { type: 'json' }
import javascript from '../data/requested-content-js.json' with { type: 'json' }
import api from '../data/requested-content-api.json' with { type: 'json' }
import ui from '../data/requested-content-ui.json' with { type: 'json' }
import git from '../data/requested-content-git.json' with { type: 'json' }
import { measureLix } from './readability.js'

const previous = new Map([...originals, ...expanded].map(card => [card.id, card]))
const content = { ...javascript, ...api, ...ui, ...git }
const categories = new Set(['Javascript', 'React', 'API', 'Git', 'Typescript'])
const seenIds = new Set()
const seenTerms = new Set()

// The manifest is case-sensitive. Existing equivalent terms keep their IDs so
// saved student explanations still refer to the same concept after renaming.
export const requestedCards = terms.map(([term, category, previousId]) => {
  const old = previous.get(previousId)
  if (previousId && !old) throw new Error(`Unknown source card: ${previousId}`)
  const id = previousId ?? `term-${createHash('sha256').update(term).digest('hex').slice(0, 16)}`
  const [explanation, example] = content[term] ?? [originalExplanations[previousId], old?.example]
  if (seenIds.has(id) || seenTerms.has(term)) throw new Error(`Duplicate catalog entry: ${term}`)
  if (!categories.has(category) || !explanation || !example) throw new Error(`Incomplete card: ${term}`)
  if (measureLix(explanation).rounded !== 20) throw new Error(`Expected rounded LIX 20: ${term}`)
  seenIds.add(id)
  seenTerms.add(term)
  return { id, term, category, explanation, example }
})

for (const term of Object.keys(content)) {
  if (!seenTerms.has(term)) throw new Error(`Unused card content: ${term}`)
}
