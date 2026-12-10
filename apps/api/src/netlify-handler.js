import serverless from 'serverless-http'
import { createApp } from './app.js'

export function createNetlifyHandler(appFactory = async () => {
  if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) {
    throw new Error('Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Netlify Functions')
  }
  return createApp({ initialize: false, secureCookies: true, serveStatic: false })
}) {
  let adapterPromise
  return async (event, context) => {
    // Supports both the public rewrite and direct function invocation.
    const path = event.path.replace(/^\/\.netlify\/functions\/api(?=\/|$)/, '') || '/'
    try {
      adapterPromise ??= appFactory().then(({ app }) => serverless(app, {
        request(req, incomingEvent) {
          // Netlify sets this platform header; never trust arbitrary X-Forwarded-For.
          req.netlifyClientIp = incomingEvent.headers?.['x-nf-client-connection-ip'] ?? 'unknown-netlify-client'
        },
      })).catch(error => { adapterPromise = undefined; throw error })
      const adapter = await adapterPromise
      return await adapter({ ...event, path }, context)
    } catch (error) {
      console.error('Netlify API initialization failed:', error.message)
      return {
        statusCode: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ error: 'API er ikke klar. Kontrollér databaseopsætningen.' }),
      }
    }
  }
}
