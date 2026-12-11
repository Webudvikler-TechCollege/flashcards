import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import original from '../data/flashcards.json' with { type: 'json' }
import expanded from '../data/flashcards-expanded.json' with { type: 'json' }
import texts from '../data/explanations-da-lix20.json' with { type: 'json' }
import { measureLix } from './readability.js'
import { migrateCards as migrateAllCards } from './migrations.js'

const migrateCards = db => migrateAllCards(db, { includeCatalog: false })

test('all 146 Danish explanations have rounded LIX 20', () => {
  const expectedIds = [...original, ...expanded].map(card => card.id).sort()
  assert.equal(Object.keys(texts).length, 146)
  assert.deepEqual(Object.keys(texts).sort(), expectedIds)
  for (const [id, text] of Object.entries(texts)) {
    const result = measureLix(text)
    assert.equal(result.rounded, 20, `${id}: ${result.score}`)
    assert.ok(text.endsWith('.'), id)
  }
})

test('LIX counts Danish letters and sentence boundaries consistently', () => {
  assert.deepEqual(measureLix('En ændring er klar. Vi ser den nu.'), {
    words: 8, sentences: 2, longWords: 1, score: 16.5, rounded: 17,
  })
  assert.equal(measureLix('Node.js kan køre kode.').sentences, 1)
  assert.throws(() => measureLix(''))
})

test('explanation migration changes only card explanations and runs once', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    await migrateCards(db)
    db.prepare('DELETE FROM migrations WHERE id = ?').run('004-danish-explanations-lix20')
    db.prepare('UPDATE cards SET explanation = ?').run('En tidligere, mere svær forklaring.')
    db.exec(`CREATE TABLE explanations (user_id INTEGER, card_id TEXT, text TEXT);
      INSERT INTO explanations VALUES (1, 'js-1', 'Elevens eget svar');`)
    db.prepare('DELETE FROM cards WHERE id = ?').run('basic-let')
    db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, ?)').run('custom-1', 'React', 'custom term', 'Lærerens eget ekstra kort', 'const x = 1;')
    const metadata = db.prepare('SELECT id, category, term, example FROM cards ORDER BY id').all()
    await migrateCards(db)
    assert.deepEqual(db.prepare('SELECT id, category, term, example FROM cards ORDER BY id').all(), metadata)
    for (const card of db.prepare('SELECT id, explanation FROM cards WHERE id != ?').all('custom-1')) {
      assert.equal(card.explanation, texts[card.id])
    }
    assert.equal(db.prepare('SELECT text FROM explanations').get().text, 'Elevens eget svar')
    assert.equal(db.prepare('SELECT explanation FROM cards WHERE id = ?').get('custom-1').explanation, 'Lærerens eget ekstra kort')
    db.prepare('UPDATE cards SET explanation = ? WHERE id = ?').run('En senere rettelse', 'js-1')
    await migrateCards(db)
    assert.equal(db.prepare('SELECT explanation FROM cards WHERE id = ?').get('js-1').explanation, 'En senere rettelse')
  } finally { db.close() }
})
