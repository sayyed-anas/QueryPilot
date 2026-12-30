import { createApp } from '../server/api.js'
import { openDb } from '../server/db.js'

// One initialization per warm instance. A failed connection can recover on a later request.
let initializing
async function start(url) {
  const db = await openDb(url)
  return createApp(db)
}

function unavailable(res, error) {
  res.statusCode = 503
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify({ error }))
}

export default async function handler(req, res) {
  const url = process.env.DATABASE_URL?.trim()
  if (!url)
    return unavailable(
      res,
      'Set DATABASE_URL to the Neon connection string in Vercel and redeploy.'
    )
  // Vercel normally passes the original URL. Restore it if the runtime passes the destination.
  const target = new URL(req.url, 'http://localhost')
  if (target.pathname === '/api/handler') {
    const route = target.searchParams.get('__qp')
    target.searchParams.delete('__qp')
    target.pathname = route ? '/api/' + route : '/health'
    req.url = target.pathname + target.search
  }
  let app
  try {
    initializing ??= start(url).catch((err) => {
      initializing = undefined
      throw err
    })
    app = await initializing
  } catch (err) {
    // Never return the connection string, provider secrets or raw database messages.
    console.error('QueryPilot database initialization failed', err.code || err.name)
    return unavailable(
      res,
      'Database setup failed. Check the Neon connection and permissions to create tables and the vector extension.'
    )
  }
  return app(req, res)
}
