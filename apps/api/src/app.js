import express from 'express'
import helmet from 'helmet'
import { rateLimit, ipKeyGenerator } from 'express-rate-limit'
import { openDatabase, initializeSchema } from './database.js'
import { DatabaseRateLimitStore } from './rate-limit-store.js'
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { migrateCards } from './migrations.js'
import { resolve } from 'node:path'

const scrypt = promisify(scryptCallback)
const hashToken = token => createHash('sha256').update(token).digest('hex')
const lifetime = 1000 * 60 * 60 * 24 * 7

export async function createApp({
  databasePath,
  databaseUrl = process.env.TURSO_DATABASE_URL,
  authToken = process.env.TURSO_AUTH_TOKEN,
  database,
  initialize = !databaseUrl,
  secureCookies = process.env.COOKIE_SECURE === 'true',
  trustProxy = false,
  serveStatic = false,
  staticDirectory,
} = {}) {
  const db = database ?? await openDatabase({ databasePath, databaseUrl, authToken })
  if (initialize) {
    try {
      await initializeSchema(db)
      await migrateCards(db)
    } catch (error) { db.close(); throw error }
  }
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', trustProxy)
  app.use(helmet({ contentSecurityPolicy: { directives: { 'style-src': ["'self'", 'https://fonts.googleapis.com'], 'font-src': ["'self'", 'https://fonts.gstatic.com'], 'upgrade-insecure-requests': secureCookies ? [] : null } }, strictTransportSecurity: secureCookies ? undefined : false }))
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    // Custom header + JSON, without CORS, prevents cross-origin form submissions.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (req.get('X-Devcards-Request') !== '1' || !req.is('application/json'))) {
      return res.status(403).json({ error: 'Ugyldig request.' })
    }
    next()
  })
  app.use(express.json({ limit: '32kb' }))
  app.use('/api', async (req, res, next) => {
    const cookie = (req.headers.cookie ?? '').split(';').map(part => part.trim()).find(part => part.startsWith('devcards_session='))
    const token = cookie?.slice('devcards_session='.length)
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      req.tokenHash = hashToken(token)
      req.user = await db.prepare('SELECT users.id, users.email FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?').get(req.tokenHash, Date.now())
    }
    next()
  })
  const authLimit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
    store: new DatabaseRateLimitStore(db),
    keyGenerator: req => ipKeyGenerator(req.netlifyClientIp ?? req.ip),
    message: { error: 'For mange forsøg. Prøv igen om 15 minutter.' },
  })
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' }
  async function session(req, res, user) {
    await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now())
    if (req.tokenHash) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash)
    const token = randomBytes(32).toString('hex')
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), user.id, Date.now() + lifetime)
    res.cookie('devcards_session', token, { ...cookieOptions, maxAge: lifetime })
    return { id: user.id, email: user.email }
  }
  const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Log ind for at gemme og hente dine forklaringer.' })
  app.get('/api/health', async (req, res) => {
    await db.prepare('SELECT id FROM cards LIMIT 1').get()
    res.json({ status: 'ok' })
  })
  app.get('/api/cards', async (req, res) => {
    res.json({ cards: await db.prepare('SELECT id, category, term, explanation, example FROM cards ORDER BY rowid').all() })
  })
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user ?? null }))
  for (const action of ['register', 'login']) {
    app.post(`/api/auth/${action}`, authLimit, async (req, res) => {
      const { email, password } = req.body ?? {}
      if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 10 || password.length > 128) {
        return res.status(400).json({ error: 'Angiv en gyldig e-mail og en adgangskode på 10–128 tegn.' })
      }
      const normalizedEmail = email.trim().toLowerCase()
      if (action === 'register') {
        const salt = randomBytes(16).toString('hex')
        const hash = (await scrypt(password, salt, 64)).toString('hex')
        const result = await db.prepare('INSERT INTO users (email, password_hash, salt) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING id').get(normalizedEmail, hash, salt)
        if (!result) return res.status(409).json({ error: 'E-mailadressen er allerede i brug.' })
        return res.status(201).json({ user: await session(req, res, { id: Number(result.id), email: normalizedEmail }) })
      }
      const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail)
      const candidate = await scrypt(password, user?.salt ?? 'dummy-salt-for-missing-user', 64)
      if (!user || !timingSafeEqual(candidate, Buffer.from(user.password_hash, 'hex'))) return res.status(401).json({ error: 'Forkert e-mail eller adgangskode.' })
      res.json({ user: await session(req, res, user) })
    })
  }
  app.post('/api/auth/logout', async (req, res) => {
    if (req.tokenHash) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash)
    res.clearCookie('devcards_session', cookieOptions)
    res.json({ ok: true })
  })
  app.get('/api/explanations', requireUser, async (req, res) => {
    res.json({ explanations: await db.prepare('SELECT card_id AS cardId, text, updated_at AS updatedAt FROM explanations WHERE user_id = ?').all(req.user.id) })
  })
  app.put('/api/explanations/:cardId', requireUser, async (req, res) => {
    if (!await db.prepare('SELECT id FROM cards WHERE id = ?').get(req.params.cardId)) return res.status(404).json({ error: 'Begrebet findes ikke.' })
    const text = req.body?.text
    if (typeof text !== 'string' || text.length > 10000) return res.status(400).json({ error: 'Forklaringen må højst være 10.000 tegn.' })
    const updatedAt = new Date().toISOString()
    await db.prepare('INSERT INTO explanations (user_id, card_id, text, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, card_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at').run(req.user.id, req.params.cardId, text, updatedAt)
    res.json({ explanation: { cardId: req.params.cardId, text, updatedAt } })
  })
  app.use('/api', (req, res) => res.status(404).json({ error: 'API-ruten findes ikke.' }))
  if (serveStatic) {
    if (!staticDirectory) throw new Error('Provide staticDirectory when serving the frontend')
    const web = staticDirectory
    app.use(express.static(web))
    app.get('/{*path}', (req, res) => res.sendFile(resolve(web, 'index.html')))
  }
  app.use((error, req, res, _next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Ugyldig JSON.' })
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'For meget indhold.' })
    console.error(error)
    res.status(500).json({ error: 'Der opstod en serverfejl. Prøv igen.' })
  })
  return { app, db }
}
