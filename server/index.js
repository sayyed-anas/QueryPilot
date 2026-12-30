import 'dotenv/config'
import express from 'express'
import { createServer as createHttpServer } from 'node:http'
import path from 'node:path'
import { openDb } from './db.js'
import { createApp } from './api.js'
const dev = process.argv.includes('--dev')
const db = await openDb()
const app = createApp(db, dev)
const server = createHttpServer(app)
let vite
const port = Number(process.env.PORT || 5173)
if (dev) {
  const { createServer } = await import('vite')
  vite = await createServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else {
  app.use(express.static('dist'))
  app.get('/{*path}', (req, res) => res.sendFile(path.resolve('dist/index.html')))
}
server.listen(port, dev ? 'localhost' : '0.0.0.0', () =>
  console.log('QueryPilot | ' + db.storage + ' | http://localhost:' + port)
)
async function stop() {
  server.close()
  await vite?.close()
  await db.close()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
