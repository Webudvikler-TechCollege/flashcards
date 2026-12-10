import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './app.js'

test('healthcheck and secure authentication behind a configured proxy', async () => {
  const { app, db } = await createApp({ databasePath: ':memory:', secureCookies: true, trustProxy: 1 })
  assert.equal(app.get('trust proxy'), 1)
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api`
  try {
    const health = await fetch(`${base}/health`)
    assert.equal(health.status, 200)
    assert.deepEqual(await health.json(), { status: 'ok' })
    const result = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Devcards-Request': '1',
        'X-Forwarded-For': '203.0.113.42',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({ email: 'railway@example.com', password: 'a-long-test-password' }),
    })
    assert.equal(result.status, 201)
    const cookie = result.headers.get('set-cookie')
    assert.match(cookie, /Secure/)
    assert.match(cookie, /HttpOnly/)
    const me = await fetch(`${base}/auth/me`, { headers: { Cookie: cookie.split(';')[0] } })
    assert.equal((await me.json()).user.email, 'railway@example.com')
  } finally {
    await new Promise(resolve => server.close(resolve))
    db.close()
  }
})
