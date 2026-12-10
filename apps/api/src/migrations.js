import originalCards from '../data/flashcards.json' with { type: 'json' }
import expandedCards from '../data/flashcards-expanded.json' with { type: 'json' }
import labels from '../data/card-labels.json' with { type: 'json' }
import danishExplanations from '../data/explanations-da-lix20.json' with { type: 'json' }
import { measureLix } from './readability.js'
import { batch } from './database.js'

// Run explicitly before a remote deployment, not on every function cold start.
export async function migrateCards(db) {
  await db.exec('BEGIN IMMEDIATE')
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS cards (
        id TEXT PRIMARY KEY NOT NULL,
        category TEXT NOT NULL,
        term TEXT NOT NULL,
        explanation TEXT NOT NULL,
        example TEXT NOT NULL
      );
    `)
    const batches = [
      ['001-import-cards', originalCards],
      ['002-expand-cards', expandedCards],
    ]
    for (const [migrationId, cards] of batches) {
      if (await db.prepare('SELECT id FROM migrations WHERE id = ?').get(migrationId)) continue
      const ids = new Set()
      const statements = cards.map(card => {
        if (['id', 'category', 'term', 'explanation', 'example'].some(key => typeof card[key] !== 'string' || !card[key].trim()) || ids.has(card.id)) {
          throw new Error(`Invalid or duplicate card in ${migrationId}: ${card.id}`)
        }
        ids.add(card.id)
        return {
          sql: 'INSERT INTO cards (id, category, term, explanation, example) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
          args: [card.id, card.category, card.term, card.explanation, card.example],
        }
      })
      statements.push({ sql: 'INSERT INTO migrations (id, applied_at) VALUES (?, ?)', args: [migrationId, new Date().toISOString()] })
      await batch(db, statements)
    }
    const labelsMigration = '003-english-terms-and-categories'
    if (!await db.prepare('SELECT id FROM migrations WHERE id = ?').get(labelsMigration)) {
      const { categories, translations } = labels
      const cards = await db.prepare('SELECT id, category, term FROM cards').all()
      await batch(db, cards.map(card => ({
        sql: 'UPDATE cards SET category = ?, term = ? WHERE id = ?',
        args: [categories[card.category] ?? card.category, (translations[card.id] ?? card.term).trim().toLowerCase(), card.id],
      })))
      await db.prepare('INSERT INTO migrations (id, applied_at) VALUES (?, ?)').run(labelsMigration, new Date().toISOString())
    }
    const explanationMigration = '004-danish-explanations-lix20'
    if (!await db.prepare('SELECT id FROM migrations WHERE id = ?').get(explanationMigration)) {
      const updates = Object.entries(danishExplanations).map(([id, explanation]) => {
        if (measureLix(explanation).rounded !== 20) throw new Error(`Expected rounded LIX 20 for ${id}`)
        return { sql: 'UPDATE cards SET explanation = ? WHERE id = ?', args: [explanation, id] }
      })
      updates.push({ sql: 'INSERT INTO migrations (id, applied_at) VALUES (?, ?)', args: [explanationMigration, new Date().toISOString()] })
      await batch(db, updates)
    }
    await db.exec('COMMIT')
  } catch (error) {
    await db.exec('ROLLBACK')
    throw error
  }
}
