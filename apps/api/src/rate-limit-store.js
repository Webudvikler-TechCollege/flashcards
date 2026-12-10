import { createHash } from 'node:crypto'

// A shared database store: limits survive function cold starts and replicas.
export class DatabaseRateLimitStore {
  constructor(db) { this.db = db; this.localKeys = false }
  init(options) { this.windowMs = options.windowMs }
  key(ip) { return createHash('sha256').update(`auth:${ip}`).digest('hex') }
  async increment(ip) {
    const now = Date.now()
    const row = await this.db.prepare(`
      INSERT INTO rate_limits (key, hits, reset_at) VALUES (?, 1, ?)
      ON CONFLICT(key) DO UPDATE SET
        hits = CASE WHEN reset_at <= ? THEN 1 ELSE hits + 1 END,
        reset_at = CASE WHEN reset_at <= ? THEN excluded.reset_at ELSE reset_at END
      RETURNING hits, reset_at
    `).get(this.key(ip), now + this.windowMs, now, now)
    // Avoid retaining old IP hashes indefinitely.
    await this.db.prepare('DELETE FROM rate_limits WHERE reset_at < ?').run(now - this.windowMs)
    return { totalHits: Number(row.hits), resetTime: new Date(Number(row.reset_at)) }
  }
  async decrement(ip) {
    await this.db.prepare('UPDATE rate_limits SET hits = MAX(0, hits - 1) WHERE key = ?').run(this.key(ip))
  }
  async resetKey(ip) {
    await this.db.prepare('DELETE FROM rate_limits WHERE key = ?').run(this.key(ip))
  }
}
