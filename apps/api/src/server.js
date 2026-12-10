import { createApp } from './app.js'

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0)
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error('TRUST_PROXY_HOPS must be a non-negative integer')
}
const { app, db } = createApp({
  databasePath: process.env.DATABASE_PATH,
  trustProxy: trustProxyHops || false,
})
const port = Number(process.env.PORT ?? 3001)
const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
const server = app.listen(port, host, () => console.log(`DevCards listening on ${host}:${port}`))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { db.close(); process.exit(0) }))
}
