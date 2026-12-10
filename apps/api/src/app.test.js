import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './app.js'

 test('login, isolation, validation, logout and persistence', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'devcards-'))
  const databasePath = join(directory, 'test.sqlite')
  let db, server, base
  async function start() {
    const instance = await createApp({ databasePath })
    db = instance.db
    server = instance.app.listen(0, '127.0.0.1')
    await new Promise(resolve => server.once('listening', resolve))
    base = `http://127.0.0.1:${server.address().port}/api`
  }
  async function stop() {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    db.close()
  }
  async function request(path, { method = 'GET', body, cookie, csrf = true } = {}) {
    const response = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-Devcards-Request': '1' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0], headers: response.headers }
  }
  await start()
  try {
    const cards = await request('/cards')
    assert.equal(cards.data.cards.length, 146)
    assert.equal((await request('/explanations')).status, 401)
    assert.equal((await request('/auth/register', { method: 'POST', body: { email: 'bad', password: 'short' } })).status, 400)
    const credentials = { email: 'student@example.com', password: 'Very-secret-password-42' }
    const registered = await request('/auth/register', { method: 'POST', body: credentials })
    assert.equal(registered.status, 201)
    assert.match(registered.headers.get('set-cookie'), /HttpOnly/)
    assert.match(registered.headers.get('set-cookie'), /SameSite=Lax/)
    const cookie = registered.cookie
    assert.equal((await request('/auth/me', { cookie })).data.user.email, credentials.email)
    assert.equal((await request('/auth/register', { method: 'POST', body: credentials })).status, 409)
    assert.equal((await request('/auth/login', { method: 'POST', body: { ...credentials, password: 'wrong-password-42' } })).status, 401)
    assert.equal((await request('/explanations/js-1', { method: 'PUT', cookie, csrf: false, body: { text: 'blocked' } })).status, 403)
    assert.equal((await request('/explanations/unknown', { method: 'PUT', cookie, body: { text: 'x' } })).status, 404)
    assert.equal((await request('/explanations/js-1', { method: 'PUT', cookie, body: { text: 'x'.repeat(10001) } })).status, 400)
    const text = 'En funktion husker sit omgivende scope.'
    assert.equal((await request('/explanations/js-1', { method: 'PUT', cookie, body: { text } })).status, 200)
    assert.equal((await request('/explanations', { cookie })).data.explanations[0].text, text)
    const other = await request('/auth/register', { method: 'POST', body: { email: 'other@example.com', password: credentials.password } })
    assert.deepEqual((await request('/explanations', { cookie: other.cookie })).data.explanations, [])
    await request('/explanations/js-1', { method: 'PUT', cookie: other.cookie, body: { text: 'Et andet svar', userId: registered.data.user.id } })
    assert.equal((await request('/explanations', { cookie })).data.explanations[0].text, text)
    await stop()
    await start()
    assert.equal((await request('/explanations', { cookie })).data.explanations[0].text, text)
    await request('/auth/logout', { method: 'POST', cookie, body: {} })
    assert.equal((await request('/explanations', { cookie })).status, 401)
    const login = await request('/auth/login', { method: 'POST', body: credentials })
    assert.equal(login.status, 200)
    assert.equal((await request('/explanations', { cookie: login.cookie })).data.explanations[0].text, text)
    const stored = db.prepare('SELECT password_hash FROM users WHERE email = ?').get(credentials.email)
    assert.notEqual(stored.password_hash, credentials.password)
  } finally {
    await stop()
    rmSync(directory, { recursive: true, force: true })
  }
})
