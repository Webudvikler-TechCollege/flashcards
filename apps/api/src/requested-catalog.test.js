import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import manifest from '../data/requested-terms.json' with { type: 'json' }
import { requestedCards } from './requested-catalog.js'
import { migrateCards } from './migrations.js'
import { measureLix } from './readability.js'

test('catalog preserves exact titles and all 278 unique requested terms', () => {
  assert.equal(requestedCards.length, 278)
  assert.equal(new Set(requestedCards.map(card => card.id)).size, 278)
  assert.equal(new Set(requestedCards.map(card => card.term)).size, 278)
  assert.deepEqual(requestedCards.map(card => card.term), manifest.map(row => row[0]))
  const titles = requestedCards.map(card => card.term)
  for (const term of ['variabel', 'Spread Operator', 'JSON.parse()', 'document.cookie()', '.localStorage()', 'for…of', 'do… while', 'HTTP method', 'http method', 'browserRouter', 'useState()', 'Component', 'NaN', 'README', 'Vite']) {
    assert.ok(titles.includes(term), term)
  }
  assert.equal(titles.filter(term => term === 'push').length, 1)
  for (const card of requestedCards) {
    assert.equal(measureLix(card.explanation).rounded, 20, card.term)
    assert.ok(card.example.trim(), card.term)
  }
  assert.deepEqual([...new Set(requestedCards.map(card => card.category))].sort(), ['API', 'Git', 'Javascript', 'React', 'Typescript'])
  assert.equal(requestedCards.find(card => card.term === 'useState()').id, 'react-2')
  assert.match(requestedCards.find(card => card.term === 'document.cookie()').example, /document\.cookie =/)
  assert.match(requestedCards.find(card => card.term === '.localStorage()').example, /localStorage\.setItem/)
})

test('replacement archives old cards and retains every student answer', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    await migrateCards(db, { includeCatalog: false })
    const oldClosure = db.prepare('SELECT * FROM cards WHERE id = ?').get('js-1')
    db.exec(`CREATE TABLE explanations (user_id INTEGER, card_id TEXT, text TEXT);
      INSERT INTO explanations VALUES (1, 'js-1', 'Et svar til et udgået kort');
      INSERT INTO explanations VALUES (1, 'react-2', 'Et svar til en omdøbt hook');`)
    const answers = db.prepare('SELECT * FROM explanations').all()
    await migrateCards(db)
    const actual = db.prepare('SELECT * FROM cards ORDER BY id').all()
    assert.equal(actual.length, 278)
    for (const expected of requestedCards) {
      assert.deepEqual({ ...actual.find(card => card.id === expected.id) }, expected)
    }
    assert.deepEqual(db.prepare('SELECT * FROM explanations').all(), answers)
    const archived = db.prepare('SELECT * FROM archived_cards WHERE id = ?').get('js-1')
    assert.ok(archived.archived_at)
    const { archived_at: _date, ...metadata } = archived
    assert.deepEqual(metadata, { ...oldClosure })
    assert.equal(db.prepare('SELECT count(*) AS count FROM archived_cards').get().count, 53)
    assert.equal(db.prepare('SELECT term FROM cards WHERE id = ?').get('react-2').term, 'useState()')
    // Later teacher edits and deletions must not be overwritten on restart.
    db.prepare('UPDATE cards SET term = ?, explanation = ? WHERE id = ?').run('My chosen case', 'Min senere rettelse', 'react-2')
    db.prepare('DELETE FROM cards WHERE id = ?').run('js-5')
    await migrateCards(db)
    assert.equal(db.prepare('SELECT count(*) AS count FROM cards').get().count, 277)
    assert.equal(db.prepare('SELECT term FROM cards WHERE id = ?').get('react-2').term, 'My chosen case')
    assert.equal(db.prepare('SELECT count(*) AS count FROM archived_cards').get().count, 53)
  } finally { db.close() }
})
