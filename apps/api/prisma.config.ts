import { defineConfig } from 'prisma/config'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

// Same default database as src/app.js. Studio introspects SQLite directly;
// no Prisma Client, schema migration or database reset is needed.
const databasePath = process.env.DATABASE_PATH
  ? resolve(process.env.DATABASE_PATH)
  : fileURLToPath(new URL('./storage/flashcards.sqlite', import.meta.url))

export default defineConfig({
  datasource: { url: pathToFileURL(databasePath).href },
})
