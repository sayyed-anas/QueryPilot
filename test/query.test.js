import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openDb } from '../server/db.js'
import { demo, overview } from '../server/demo.js'
import { compile, execute, preview } from '../server/query.js'
import { localPlan } from '../server/local.js'
import { analyze } from '../server/ai.js'
import { importTable, lookup, prepare } from '../server/sources.js'
let db, user
before(async () => {
  db = await openDb('', 'memory://')
  user = await db.one('insert into qp_users(id) values ($1) returning id', [randomUUID()])
})
after(async () => await db.close())
const run = (q, prior) => execute(db, demo, localPlan(q, demo, prior))
test('every built-in example executes and returns data', async () => {
  for (const q of [
    ...demo.questions,
    'Revenue by region',
    'Top 5 products by sales',
    'Monthly order trends',
    'Profit by category',
  ]) {
    const { rows } = await run(q)
    assert.ok(rows.length, q)
  }
})
test('date windows match the independently computed overview', async () => {
  for (const n of [7, 30, 90]) {
    const { now, before } = await overview(db, n)
    const { rows } = await run('Total revenue in the last ' + n + ' days')
    assert.equal(rows[0].value, now.revenue)
    const comparison = await run('Compare revenue by channel vs the previous ' + n + ' days')
    const total = (k) => +comparison.rows.reduce((a, r) => a + r[k], 0).toFixed(2)
    assert.equal(total('value'), now.revenue)
    assert.equal(total('previous'), before.revenue)
  }
})
test('follow-up grouping preserves metric and date window', async () => {
  const { plan, rows } = await run('Top 5 products by revenue in the last 6 months')
  assert.equal(rows.length, 5)
  assert.equal(plan.days, 180)
  assert.equal(plan.limit, 5)
  const second = await run('Now by region', plan)
  assert.equal(second.plan.group, 'region')
  assert.equal(second.plan.days, 180)
  assert.equal(second.rows.length, 4)
})
test('unsupported identifiers, operations and limits are rejected before execution', () => {
  const p = { aggregate: 'sum', metric: 'revenue' }
  for (const extra of [
    { group: 'missing' },
    { group: 'constructor' },
    { order: 'custom' },
    { aggregate: 'execute' },
    { limit: 5000 },
    { sql: 'raw' },
    { metric: 'channel' },
    { filters: [{ column: 'city', op: '=', value: 'Berlin' }] },
  ])
    assert.throws(() => compile({ ...p, ...extra }, demo))
})
test('filter values are PostgreSQL bind parameters', async () => {
  const plan = localPlan('Sum revenue where region = West', demo)
  const { sql, params, rows } = await execute(db, demo, plan)
  assert.ok(!sql.includes('West'))
  assert.equal(params[0], 'West')
  assert.ok(rows[0].value > 0)
})
test('read transaction disallows writes', async () => {
  await assert.rejects(
    db.read('update qp_sales set quantity=quantity where false', []),
    /read.only/i
  )
})
test('uploads validate headers, infer types, preserve numeric-looking codes and handle missing values', async () => {
  assert.throws(() => prepare({ name: 'x', headers: ['A B', 'a_b'], rows: [[1, 2]] }))
  const id = await importTable(db, user, {
    name: 'New data',
    headers: ['City', 'Store code', 'Day', 'Amount'],
    rows: [
      ['Pune', '001', '2026-03-15', 17],
      ['Pune', '003', '2026-03-16', 19],
      ['Mumbai', '005', '2026-03-17', null],
    ],
  })
  const source = await lookup(db, user, id)
  assert.deepEqual(source.columns, {
    day: 'date',
    amount: 'number',
    store_code: 'text',
    city: 'text',
  })
  assert.equal((await preview(db, source)).length, 3)
  const result = await execute(db, source, localPlan('Sum amount by city', source))
  assert.deepEqual(result.rows, [
    { label: 'Pune', value: 36 },
    { label: 'Mumbai', value: null },
  ])
  const monthly = await execute(db, source, localPlan('Monthly row count by day', source))
  assert.equal(monthly.rows[0].value, 3)
  await assert.rejects(lookup(db, { id: randomUUID() }, id), /not found/)
})
test('Groq adapter retries invalid plan, retrieves scoped example and records usage (mock HTTP)', async (t) => {
  process.env.AI_PROVIDER = 'groq'
  process.env.GROQ_API_KEY = 'test-placeholder'
  const plan = { metric: 'revenue', aggregate: 'sum', group: 'region' }
  const responses = [
    { ...plan, group: 'unknown' },
    plan,
    { summary: 'Regional sales vary.', followUp: 'Which channel leads?' },
  ]
  const old = globalThis.fetch
  t.after(() => {
    globalThis.fetch = old
    delete process.env.GROQ_API_KEY
    delete process.env.AI_PROVIDER
  })
  const vector = Array(384).fill(0.1)
  await db.query(
    "insert into qp_runs(id,user_id,source,question,result,encoder,embedding) values ($1,$2,'demo','Example',$3,'local',$4::vector)",
    [randomUUID(), user.id, JSON.stringify({ plan }), JSON.stringify(vector)]
  )
  let calls = 0
  globalThis.fetch = async (url, req) => {
    const data = JSON.parse(req.body)
    if (calls === 1) assert.ok(JSON.parse(data.messages[1].content).repair)
    calls++
    return Response.json({
      choices: [{ message: { content: JSON.stringify(responses.shift()) } }],
      usage: { prompt_tokens: 12, completion_tokens: 6 },
    })
  }
  const { result } = await analyze(db, user, demo, 'Revenue by region')
  assert.equal(calls, 3)
  assert.equal(result.repaired, true)
  assert.equal(result.retrieved, 1)
  assert.equal(result.usage.input, 36)
  assert.equal(result.rows.length, 4)
  assert.ok(result.aiReport)
})
test('Gemini generation and embedding response formats (mock HTTP)', async (t) => {
  process.env.AI_PROVIDER = 'gemini'
  process.env.GEMINI_API_KEY = 'test-placeholder'
  process.env.EMBEDDING_MODE = 'gemini'
  const old = globalThis.fetch
  t.after(() => {
    globalThis.fetch = old
    delete process.env.AI_PROVIDER
    delete process.env.GEMINI_API_KEY
    delete process.env.EMBEDDING_MODE
  })
  const messages = [
    { aggregate: 'count', group: 'channel' },
    { summary: 'Orders vary.', followUp: 'Show revenue' },
  ]
  globalThis.fetch = async (url) =>
    url.endsWith('embedContent')
      ? Response.json({ embedding: { values: Array(384).fill(0.22) } })
      : Response.json({
          candidates: [{ content: { parts: [{ text: JSON.stringify(messages.shift()) }] } }],
          usageMetadata: { promptTokenCount: 12, totalTokenCount: 15 },
        })
  const { result, encoder } = await analyze(db, user, demo, 'Orders by channel')
  assert.equal(encoder, 'gemini')
  assert.equal(result.engine, 'gemini')
  assert.equal(result.usage.output, 6)
  assert.equal(result.rows.length, 4)
})
test('SQL compiler only resolves controlled datasets', () => {
  const plan = { aggregate: 'count' }
  assert.throws(
    () =>
      compile(plan, {
        id: 'other',
        kind: 'Table',
        schema: 'public',
        table: 'other_reports',
        columns: { city: 'text' },
      }),
    /sample store/
  )
  const { sql } = compile(plan, { ...demo, table: 'other_reports' })
  assert.match(sql, /FROM "qp_sales"/)
  assert.doesNotMatch(sql, /other_reports/)
})
