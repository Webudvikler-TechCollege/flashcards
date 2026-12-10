import { readFileSync } from 'node:fs'

// Import exactly once: database edits and deletions must survive restarts.
export function migrateCards(db) {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`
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
      ['001-import-cards', '../data/flashcards.json'],
      ['002-expand-cards', '../data/flashcards-expanded.json'],
    ]
    for (const [migrationId, file] of batches) {
      if (db.prepare('SELECT id FROM migrations WHERE id = ?').get(migrationId)) continue
      const cards = JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))
      const insert = db.prepare('INSERT INTO cards (id, category, term, explanation, example) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING')
      const ids = new Set()
      for (const card of cards) {
        if (['id', 'category', 'term', 'explanation', 'example'].some(key => typeof card[key] !== 'string' || !card[key].trim()) || ids.has(card.id)) {
          throw new Error(`Invalid or duplicate card in ${file}: ${card.id}`)
        }
        ids.add(card.id)
        insert.run(card.id, card.category, card.term, card.explanation, card.example)
      }
      db.prepare('INSERT INTO migrations (id, applied_at) VALUES (?, ?)').run(migrationId, new Date().toISOString())
    }
    const labelsMigration = '003-english-terms-and-categories'
    if (!db.prepare('SELECT id FROM migrations WHERE id = ?').get(labelsMigration)) {
      const { categories, translations } = JSON.parse(readFileSync(new URL('../data/card-labels.json', import.meta.url), 'utf8'))
      const update = db.prepare('UPDATE cards SET category = ?, term = ? WHERE id = ?')
      for (const card of db.prepare('SELECT id, category, term FROM cards').all()) {
        update.run(
          categories[card.category] ?? card.category,
          (translations[card.id] ?? card.term).trim().toLowerCase(),
          card.id,
        )
      }
      db.prepare('INSERT INTO migrations (id, applied_at) VALUES (?, ?)').run(labelsMigration, new Date().toISOString())
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
