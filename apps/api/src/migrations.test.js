import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { migrateCards as migrateAllCards } from './migrations.js'

// Historical migrations remain regression-tested in isolation.
const migrateCards = db => migrateAllCards(db, { includeCatalog: false })
import { createApp } from './app.js'

test('one-time import preserves edits, deletions and existing student data', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    // Existing pre-migration student data must remain untouched.
    db.exec(`CREATE TABLE explanations (user_id INTEGER, card_id TEXT, text TEXT);
      INSERT INTO explanations VALUES (1, 'js-1', 'Mit eget svar');`)
    await migrateCards(db)
    assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count, 146)
    assert.equal(db.prepare("SELECT term FROM cards WHERE id = 'js-1'").get().term, 'closure')
    db.prepare('UPDATE cards SET explanation = ? WHERE id = ?').run('Ny forklaring', 'js-1')
    db.prepare('DELETE FROM cards WHERE id = ?').run('js-2')
    await migrateCards(db)
    assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count, 145)
    assert.equal(db.prepare("SELECT explanation FROM cards WHERE id = 'js-1'").get().explanation, 'Ny forklaring')
    assert.equal(db.prepare('SELECT text FROM explanations').get().text, 'Mit eget svar')
    db.exec('DELETE FROM cards')
    await migrateCards(db)
    assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count, 0)
  } finally { db.close() }
})

test('expands an existing database without replacing edits or student answers', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(`
      CREATE TABLE migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
      INSERT INTO migrations VALUES ('001-import-cards', '2026-01-01');
      -- Test the additive expansion independently of the later, intentional rewrite.
      INSERT INTO migrations VALUES ('004-danish-explanations-lix20', '2026-01-01');
      CREATE TABLE cards (id TEXT PRIMARY KEY, category TEXT, term TEXT, explanation TEXT, example TEXT);
      CREATE TABLE explanations (user_id INTEGER, card_id TEXT, text TEXT);
      INSERT INTO explanations VALUES (1, 'js-1', 'Elevens forklaring');
    `)
    const original = JSON.parse(readFileSync(new URL('../data/flashcards.json', import.meta.url), 'utf8'))
    const expanded = JSON.parse(readFileSync(new URL('../data/flashcards-expanded.json', import.meta.url), 'utf8'))
    const all = [...original, ...expanded]
    assert.equal(new Set(all.map(card => card.id)).size, 146)
    assert.equal(new Set(all.map(card => card.term.trim().toLowerCase())).size, 146)
    assert.equal(new Set(expanded.map(card => card.category)).size, 11)
    for (const card of original) {
      db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, ?)').run(card.id, card.category, card.term, card.explanation, card.example)
    }
    db.prepare('UPDATE cards SET explanation = ? WHERE id = ?').run('Lærerens rettelse', 'js-1')
    db.prepare('DELETE FROM cards WHERE id = ?').run('js-2')
    await migrateCards(db)
    assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count, 145)
    assert.equal(db.prepare("SELECT explanation FROM cards WHERE id = 'js-1'").get().explanation, 'Lærerens rettelse')
    assert.equal(db.prepare('SELECT text FROM explanations').get().text, 'Elevens forklaring')
    assert.equal(db.prepare("SELECT term FROM cards WHERE id = 'router-outlet'").get().term, 'outlet')
    db.prepare('UPDATE cards SET explanation = ? WHERE id = ?').run('Ny Outlet-forklaring', 'router-outlet')
    db.prepare('DELETE FROM cards WHERE id = ?').run('basic-let')
    await migrateCards(db)
    assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count, 144)
    assert.equal(db.prepare("SELECT explanation FROM cards WHERE id = 'router-outlet'").get().explanation, 'Ny Outlet-forklaring')
    assert.equal(db.prepare("SELECT count(*) AS count FROM migrations WHERE id = '002-expand-cards'").get().count, 1)
  } finally { db.close() }
})

test('English lowercase labels and five categories preserve content and references', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    await migrateCards(db)
    // Simulate the pre-label-migration database, including a teacher's changes.
    db.prepare('DELETE FROM migrations WHERE id = ?').run('003-english-terms-and-categories')
    db.prepare('UPDATE cards SET term = ?, category = ?, explanation = ? WHERE id = ?').run('Afledt state', 'React', 'Min danske rettelse', 'react-derived')
    db.prepare('UPDATE cards SET term = ?, category = ? WHERE id = ?').run('useState', 'Hooks', 'react-2')
    db.prepare('UPDATE cards SET term = ?, category = ? WHERE id = ?').run('Funktion', 'Grundlæggende JS', 'basic-function')
    const before = db.prepare('SELECT id, explanation, example FROM cards ORDER BY id').all()
    await migrateCards(db)
    assert.deepEqual(db.prepare('SELECT id, explanation, example FROM cards ORDER BY id').all(), before)
    const cards = db.prepare('SELECT id, term, category FROM cards').all()
    assert.deepEqual([...new Set(cards.map(card => card.category))].sort(), ['API', 'Git', 'Javascript', 'React', 'Typescript'])
    assert.equal(cards.length, 146)
    for (const card of cards) {
      assert.equal(card.term, card.term.toLowerCase())
      assert.doesNotMatch(card.term, /[æøå]|\bog\b|\bløkke\b/i)
    }
    assert.equal(cards.find(card => card.id === 'react-derived').term, 'derived state')
    assert.equal(cards.find(card => card.id === 'react-2').term, 'usestate')
    assert.equal(cards.find(card => card.id === 'basic-function').term, 'function')
    assert.equal(cards.find(card => card.id === 'prisma-1').category, 'API')
    db.prepare('UPDATE cards SET term = ? WHERE id = ?').run('edited term', 'basic-function')
    await migrateCards(db)
    assert.equal(db.prepare("SELECT term FROM cards WHERE id = 'basic-function'").get().term, 'edited term')
  } finally { db.close() }
})

test('API reads current database content, not JSON or startup cache', async () => {
  const { app, db } = await createApp({ databasePath: ':memory:' })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api`
  try {
    db.prepare('INSERT INTO cards VALUES (?, ?, ?, ?, ?)').run('custom-1', 'JavaScript', 'Testbegreb', 'Min forklaring', 'Et eksempel')
    const response = await fetch(`${base}/cards`)
    const { cards } = await response.json()
    assert.equal(cards.length, 279)
    assert.equal(cards.find(card => card.id === 'custom-1').term, 'Testbegreb')
    const headers = { 'Content-Type': 'application/json', 'X-Devcards-Request': '1' }
    const registration = await fetch(`${base}/auth/register`, { method: 'POST', headers, body: JSON.stringify({ email: 'test@example.com', password: 'a-long-password' }) })
    headers.Cookie = registration.headers.get('set-cookie').split(';')[0]
    const save = () => fetch(`${base}/explanations/custom-1`, { method: 'PUT', headers, body: JSON.stringify({ text: 'Elevens forklaring' }) })
    assert.equal((await save()).status, 200)
    db.prepare('DELETE FROM cards WHERE id = ?').run('custom-1')
    assert.equal((await save()).status, 404)
  } finally {
    await new Promise(resolve => server.close(resolve))
    db.close()
  }
})
