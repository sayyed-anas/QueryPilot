import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import handler from '../api/handler.js'

test('missing DATABASE_URL stops the cloud function before it can create a disk database', async (t) => {
  const previous = process.env.DATABASE_URL
  delete process.env.DATABASE_URL
  const server = createServer(handler).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
    if (previous !== undefined) process.env.DATABASE_URL = previous
  })
  await once(server, 'listening')
  for (const route of ['/health', '/api/bootstrap', '/api/handler?__qp=runs&source=demo']) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + route)
    assert.equal(r.status, 503)
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.match((await r.json()).error, /DATABASE_URL/)
  }
})

test('Vercel builds Vite at the repository root and includes the SQL schema in its API', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)))
  const fn = config.functions['api/handler.js']
  assert.equal(config.outputDirectory, 'dist')
  assert.equal(config.buildCommand, 'npm run build')
  assert.equal(fn.includeFiles, 'server/schema.sql')
  assert.ok(config.rewrites.some((r) => r.source === '/health' && r.destination === '/api/handler'))
  assert.ok(
    config.rewrites.some(
      (r) => r.source.startsWith('/api/') && r.destination.startsWith('/api/handler')
    )
  )
  assert.match(
    await readFile(new URL('../' + fn.includeFiles, import.meta.url), 'utf8'),
    /CREATE TABLE IF NOT EXISTS qp_runs/
  )
})
