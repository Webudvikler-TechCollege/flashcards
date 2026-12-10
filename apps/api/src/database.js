import { createClient } from '@libsql/client/web'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

// Keep the small prepared-statement interface shared with node:sqlite.
export function wrapLibsql(client) {
  let transaction
  const executor = () => transaction ?? client
  return {
    prepare(sql) {
      return {
        async get(...args) { return (await executor().execute({ sql, args })).rows[0] },
        async all(...args) { return (await executor().execute({ sql, args })).rows },
        async run(...args) { return executor().execute({ sql, args }) },
      }
    },
    async exec(sql) {
      if (sql === 'BEGIN IMMEDIATE') {
        transaction = await client.transaction('write')
      } else if (sql === 'COMMIT' || sql === 'ROLLBACK') {
        const active = transaction
        try {
          if (sql === 'COMMIT') await active.commit()
          else await active.rollback()
        } finally { active.close(); transaction = undefined }
      } else {
        await executor().executeMultiple(sql)
      }
    },
    async batch(statements) { return executor().batch(statements, 'write') },
    close() { transaction?.close(); client.close() },
  }
}

export async function openDatabase({ databasePath, databaseUrl, authToken } = {}) {
  if (databaseUrl) {
    if (!/^(libsql|https):\/\//.test(databaseUrl)) throw new Error('TURSO_DATABASE_URL must use libsql:// or https://')
    if (!authToken) throw new Error('TURSO_AUTH_TOKEN is required')
    return wrapLibsql(createClient({ url: databaseUrl, authToken }))
  }
  if (process.env.NETLIFY) throw new Error('Netlify requires TURSO_DATABASE_URL and TURSO_AUTH_TOKEN; local storage is not persistent')
  if (!databasePath) throw new Error('Provide databasePath for local SQLite')
  const { DatabaseSync } = await import('node:sqlite')
  if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true })
  const db = new DatabaseSync(databasePath)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;')
  return db
}

export async function batch(db, statements) {
  if (db.batch) return db.batch(statements)
  for (const { sql, args = [] } of statements) db.prepare(sql).run(...args)
}

export async function initializeSchema(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS explanations (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, card_id TEXT NOT NULL, text TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(user_id, card_id));
    CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset_at INTEGER NOT NULL);
  `)
}
