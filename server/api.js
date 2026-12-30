import express from 'express'
import { randomUUID } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { z } from 'zod'
import { overview } from './demo.js'
import { session, authRoutes } from './auth.js'
import { provider, analyze, summarize } from './ai.js'
import { preview } from './query.js'
import { lookup, sources, importTable } from './sources.js'
import { fail } from './db.js'
export function createApp(db, dev = false) {
  const app = express()
  app.disable('x-powered-by')
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS || (process.env.VERCEL === '1' ? 1 : 0))
  if (proxyHops > 0 && Number.isInteger(proxyHops)) app.set('trust proxy', proxyHops)
  app.use(
    helmet({
      contentSecurityPolicy: dev
        ? false
        : {
            directives: {
              'script-src': ["'self'"],
              'img-src': ["'self'", 'data:', 'blob:'],
              'upgrade-insecure-requests': null,
            },
          },
    })
  )
  const limit = (max) =>
    rateLimit({
      windowMs: 60000,
      limit: max,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: 'Too many requests. Try again in a minute.' },
    })
  app.get('/health', (_req, res) => res.json({ ok: true }))
  app.use(
    '/api',
    limit(240),
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (
        req.method !== 'GET' &&
        (!req.is('application/json') ||
          req.get('X-QueryPilot') !== '1' ||
          req.get('Sec-Fetch-Site') === 'cross-site')
      )
        throw fail('Use a same-origin JSON request.', 403)
      next()
    },
    session(db)
  )
  app.use('/api/auth', limit(10))
  app.use('/api/import', limit(8), express.json({ limit: '6mb' }))
  app.use('/api', express.json({ limit: '12kb' }))
  authRoutes(app, db)
  app.get('/api/bootstrap', async (req, res) => {
    const user = req.user
    const list = await sources(db, user)
    const demo = await db.one(
      'SELECT count(*)::int size, min(ordered_at)::text start, max(ordered_at)::text end_date FROM qp_sales'
    )
    list[0] = { ...list[0], ...demo }
    const stats = await db.one(
      `SELECT count(*)::int AS queries,
      coalesce(sum((result->'usage'->>'input')::int),0)::int AS input, coalesce(sum((result->'usage'->>'output')::int),0)::int AS output,
      sum((result->'usage'->>'cost')::float) AS cost,
      count(*) filter(where rating=1)::int as positive,count(rating)::int as rated
      FROM qp_runs WHERE user_id=$1`,
      [user.id]
    )
    res.json({
      user,
      sources: list,
      storage: db.storage,
      mode: provider(user),
      stats,
    })
  })
  app.get('/api/overview', async (req, res) =>
    res.json(await overview(db, Number(z.enum(['7', '30', '90']).parse(req.query.days || '30'))))
  )
  app.get('/api/sources/:id', async (req, res) =>
    res.json(await preview(db, await lookup(db, req.user, req.params.id)))
  )
  app.post('/api/import', async (req, res) =>
    res.json({ id: await importTable(db, req.user, req.body) })
  )
  app.delete('/api/sources/:id', async (req, res) => {
    const id = z.uuid().parse(req.params.id)
    await db.transaction(async (tx) => {
      await tx.query('DELETE FROM qp_runs WHERE user_id=$1 AND source=$2', [req.user.id, id])
      await tx.query('DELETE FROM qp_sources WHERE user_id=$1 AND id=$2', [req.user.id, id])
    })
    res.json({ ok: true })
  })
  app.get('/api/runs', async (req, res) => {
    const source = await lookup(db, req.user, req.query.source)
    res.json(
      (
        await db.query(
          `SELECT id,question,saved,pinned,rating,created_at,result FROM qp_runs
      WHERE user_id=$1 AND source=$2 AND (saved OR pinned OR id IN (
      SELECT id FROM qp_runs WHERE user_id=$1 AND source=$2 ORDER BY created_at DESC LIMIT 200))
      ORDER BY created_at DESC`,
          [req.user.id, source.id]
        )
      ).rows
    )
  })
  app.post('/api/ask', limit(20), async (req, res) => {
    const { question, source, parent, replay, dashboard } = z
      .object({
        replay: z.boolean().optional(),
        dashboard: z.boolean().default(false),
        question: z.string().trim().min(2).max(600),
        source: z.string().max(100),
        parent: z.uuid().nullish(),
      })
      .parse(req.body)
    const s = await lookup(db, req.user, source)
    if (dashboard && (s.kind !== 'Upload' || parent || replay || !s.questions.includes(question))) {
      throw fail('Select a valid dashboard suggestion for this dataset.')
    }
    const prev = parent
      ? await db.one(
          "SELECT question,result->'plan' AS plan FROM qp_runs WHERE user_id=$1 AND id=$2 AND source=$3",
          [req.user.id, parent, source]
        )
      : null
    if (replay && (!prev || prev.question !== question))
      throw fail('Choose a previous result from this dataset.')
    const { vector, encoder, result } = await analyze(db, req.user, s, question, prev?.plan, replay)
    const run = await db.one(
      `INSERT INTO qp_runs (id,user_id,source,question,result,embedding,encoder,pinned)
      VALUES ($1,$2,$3,$4,$5,$6::vector,$7,$8) RETURNING id,question,result,saved,pinned,rating,created_at`,
      [
        randomUUID(),
        req.user.id,
        source,
        question,
        JSON.stringify(result),
        JSON.stringify(vector),
        encoder,
        dashboard,
      ]
    )
    res.json(run)
  })
  const summarizing = new Set()
  app.post('/api/runs/:id/summary', limit(10), async (req, res) => {
    const id = z.uuid().parse(req.params.id)
    const params = [req.user.id, id]
    const run = await db.one(
      'SELECT question,source,result FROM qp_runs WHERE user_id=$1 AND id=$2',
      params
    )
    if (!run) throw fail('Query not found.', 404)
    await lookup(db, req.user, run.source)
    if (summarizing.has(id)) throw fail('A summary is already in progress.', 409)
    summarizing.add(id)
    try {
      const result = await summarize(provider(req.user), run.question, run.result)
      const updated = await db.one(
        'UPDATE qp_runs SET result=$3 WHERE user_id=$1 AND id=$2 AND result=$4::jsonb RETURNING id,result',
        [...params, JSON.stringify(result), JSON.stringify(run.result)]
      )
      if (!updated) throw fail('The query has changed. Refresh your history.', 409)
      res.json(updated)
    } finally {
      summarizing.delete(id)
    }
  })
  app.patch('/api/runs/:id', async (req, res) => {
    const id = z.uuid().parse(req.params.id),
      changes = z
        .object({
          saved: z.boolean().optional(),
          pinned: z.boolean().optional(),
          rating: z.union([z.literal(1), z.literal(-1), z.null()]).optional(),
        })
        .strict()
        .parse(req.body)
    const keys = Object.keys(changes)
    if (!keys.length) throw fail('Choose a field.')
    const assignments = keys.map((k, i) => k + '=$' + (i + 3)).join(',')
    const run = await db.one(
      'UPDATE qp_runs SET ' +
        assignments +
        ' WHERE user_id=$1 AND id=$2 RETURNING id,saved,pinned,rating',
      [req.user.id, id, ...Object.values(changes)]
    )
    if (!run) throw fail('Query not found.', 404)
    res.json(run)
  })
  app.delete('/api/runs/:id', async (req, res) => {
    await db.query('DELETE FROM qp_runs WHERE id=$1 AND user_id=$2', [
      z.uuid().parse(req.params.id),
      req.user.id,
    ])
    res.json({ ok: true })
  })
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route.' }))
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof z.ZodError)
      return res
        .status(400)
        .json({ error: 'Check ' + err.issues[0].path.join('.') + '. ' + err.issues[0].message })
    if (err.type === 'entity.too.large')
      return res.status(413).json({ error: 'File too large. Try fewer rows.' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
    if (!err.public) console.error('Request failed', req.path, err.code || err.name)
    res.status(err.public ? err.status : 500).json({
      error: err.public
        ? err.message
        : 'Could not complete this operation. Check the connection, column types or filters.',
    })
  })
  return app
}
