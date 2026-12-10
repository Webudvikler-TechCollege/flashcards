import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createClient } from '@libsql/client'
import { wrapLibsql, initializeSchema } from './database.js'
import { migrateCards } from './migrations.js'
import { createApp } from './app.js'
import { createNetlifyHandler } from './netlify-handler.js'
import { DatabaseRateLimitStore } from './rate-limit-store.js'

test('Netlify adapter with async libSQL: auth, isolation, cookies and cold starts', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'devcards-libsql-'))
  const url = pathToFileURL(join(directory, 'test.sqlite')).href
  const connections = []
  const connect = () => {
    const db = wrapLibsql(createClient({ url }))
    connections.push(db)
    return db
  }
  let db = connect()
  const makeHandler = () => createNetlifyHandler(async () => {
    db = connect()
    return createApp({ database: db, initialize: false, secureCookies: true, serveStatic: false })
  })
  let handler
  async function request(path, { method = 'GET', body, cookie, csrf = true, direct = false } = {}) {
    const response = await handler({
      httpMethod: method,
      path: `${direct ? '/.netlify/functions/api' : ''}/api${path}`,
      headers: {
        host: 'devcards-test.netlify.app',
        'x-nf-client-connection-ip': '203.0.113.8',
        'x-forwarded-for': 'untrusted-input',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(csrf ? { 'x-devcards-request': '1' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      requestContext: { identity: { sourceIp: '127.0.0.1' } },
      body: body === undefined ? null : JSON.stringify(body),
      isBase64Encoded: false,
      queryStringParameters: {},
      multiValueQueryStringParameters: {},
    }, {})
    const cookieValue = response.multiValueHeaders?.['set-cookie']?.[0] ?? response.headers?.['set-cookie']
    return { status: response.statusCode, data: JSON.parse(response.body), cookie: cookieValue?.split(';')[0], rawCookie: cookieValue }
  }
  try {
    await initializeSchema(db)
    await migrateCards(db)
    await db.prepare('UPDATE cards SET explanation = ? WHERE id = ?').run('Min rettelse', 'js-1')
    await migrateCards(db)
    assert.equal((await db.prepare('SELECT explanation FROM cards WHERE id = ?').get('js-1')).explanation, 'Min rettelse')
    handler = makeHandler()
    assert.equal((await request('/health', { direct: true })).status, 200)
    assert.equal((await request('/cards')).data.cards.length, 146)
    assert.equal((await request('/explanations')).status, 401)
    const credentials = { email: 'netlify@example.com', password: 'a-secret-password' }
    const registration = await request('/auth/register', { method: 'POST', body: credentials })
    assert.equal(registration.status, 201)
    assert.match(registration.rawCookie, /HttpOnly/)
    assert.match(registration.rawCookie, /Secure/)
    assert.match(registration.rawCookie, /SameSite=Lax/)
    assert.equal((await request('/auth/register', { method: 'POST', body: credentials })).status, 409)
    assert.equal((await request('/auth/login', { method: 'POST', body: { ...credentials, password: 'wrong-password' } })).status, 401)
    const cookie = registration.cookie
    assert.equal((await request('/explanations/js-1', { method: 'PUT', cookie, csrf: false, body: { text: 'blocked' } })).status, 403)
    assert.equal((await request('/explanations/js-1', { method: 'PUT', cookie, body: { text: 'My answer' } })).status, 200)
    // New Express instance / database connection, as on a function cold start.
    handler = makeHandler()
    assert.equal((await request('/auth/me', { cookie })).data.user.email, credentials.email)
    assert.equal((await request('/explanations', { cookie })).data.explanations[0].text, 'My answer')
    const other = await request('/auth/register', { method: 'POST', body: { ...credentials, email: 'other@example.com' } })
    assert.deepEqual((await request('/explanations', { cookie: other.cookie })).data.explanations, [])
    assert.equal((await request('/auth/logout', { method: 'POST', cookie, body: {} })).status, 200)
    assert.equal((await request('/explanations', { cookie })).status, 401)
    const login = await request('/auth/login', { method: 'POST', body: credentials })
    assert.equal(login.status, 200)
    assert.equal((await request('/explanations', { cookie: login.cookie })).data.explanations[0].text, 'My answer')
    assert.equal((await request('/missing')).status, 404)

    const a = new DatabaseRateLimitStore(connect())
    const b = new DatabaseRateLimitStore(connect())
    a.init({ windowMs: 60000 }); b.init({ windowMs: 60000 })
    assert.equal((await a.increment('203.0.113.50')).totalHits, 1)
    assert.equal((await b.increment('203.0.113.50')).totalHits, 2)
    await b.resetKey('203.0.113.50')
    assert.equal((await a.increment('203.0.113.50')).totalHits, 1)
    await a.decrement('203.0.113.50')
    assert.equal((await b.increment('203.0.113.50')).totalHits, 1)

    // Rate limiting also survives switching to a fresh function instance.
    for (let i = 0; i < 30; i++) {
      const attempt = await request('/auth/login', { method: 'POST', body: {} })
      if (attempt.status === 429) break
    }
    handler = makeHandler()
    assert.equal((await request('/auth/login', { method: 'POST', body: {} })).status, 429)
  } finally {
    for (const connection of connections) connection.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('initialization errors fail closed and can be retried', async () => {
  let calls = 0
  const handler = createNetlifyHandler(async () => { calls++; throw new Error('test configuration error') })
  const event = { path: '/api/cards', httpMethod: 'GET', headers: {} }
  const first = await handler(event, {})
  const second = await handler(event, {})
  assert.equal(first.statusCode, 503)
  assert.equal(second.statusCode, 503)
  assert.equal(calls, 2)
  assert.doesNotMatch(first.body, /test configuration error/)
})
