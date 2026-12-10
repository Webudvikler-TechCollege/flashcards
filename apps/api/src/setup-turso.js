import { openDatabase, initializeSchema } from './database.js'
import { migrateCards } from './migrations.js'

if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) {
  throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the root .env file or your shell first')
}
const db = await openDatabase({ databaseUrl: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN })
try {
  await initializeSchema(db)
  await migrateCards(db)
  const { count } = await db.prepare('SELECT count(*) AS count FROM cards').get()
  console.log(`Turso is ready: ${count} cards. Existing accounts, explanations and completed migrations are preserved.`)
} finally { db.close() }
