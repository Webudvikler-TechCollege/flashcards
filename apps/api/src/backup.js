import { DatabaseSync, backup } from 'node:sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = process.env.DATABASE_PATH ?? fileURLToPath(new URL('../storage/flashcards.sqlite', import.meta.url))
const destination = process.argv[2]
if (!destination) throw new Error('Usage: npm run db:backup -- /absolute/path/backup.sqlite')
if (!existsSync(source)) throw new Error(`Database not found: ${source}`)
const target = resolve(destination)
if (existsSync(target)) throw new Error(`Refusing to overwrite: ${target}`)
mkdirSync(dirname(target), { recursive: true })
const db = new DatabaseSync(source, { readOnly: true })
try {
  // SQLite online backup includes committed WAL data, unlike a raw file copy.
  await backup(db, target)
  console.log(`Database backup saved to ${target}`)
} finally { db.close() }
