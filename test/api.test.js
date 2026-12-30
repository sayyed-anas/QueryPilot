import { test, before, after } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.js'
import { createApp } from '../server/api.js'
let db, server, base
before(async () => {
  db = await openDb('', 'memory://')
  server = createApp(db).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port + '/api/'
})
after(async () => {
  server.close()
  await db.close()
})
function browser() {
  let cookie = ''
  return async (route, body, method = body ? 'POST' : 'GET', status = 200) => {
    const r = await fetch(base + route, {
      method,
      headers: { cookie, 'Content-Type': 'application/json', 'X-QueryPilot': '1' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    const data = await r.json()
    assert.equal(r.status, status, route + ' ' + (data.error || ''))
    return data
  }
}
test('workspaces, uploads, history and bookmarks stay isolated across guests', async () => {
  const a = browser(),
    b = browser()
  assert.notEqual((await a('bootstrap')).user.id, (await b('bootstrap')).user.id)
  const { id } = await a('import', {
    name: 'Sales',
    headers: ['City', 'Amount'],
    rows: [
      ['Pune', 100],
      ['Pune', 40],
      ['Mumbai', 90],
    ],
  })
  const run = await a('ask', { question: 'Total amount by city', source: id })
  assert.equal(run.result.rows[0].value, 140)
  await a('runs/' + run.id, { pinned: true, saved: true }, 'PATCH')
  await b('runs/' + run.id, { saved: false }, 'PATCH', 404)
  await b('sources/' + id, undefined, 'GET', 404)
  await b('ask', { question: 'Total amount', source: id }, 'POST', 404)
  await b('sources/' + id, {}, 'DELETE')
  assert.equal((await a('runs?source=' + id))[0].pinned, true)
  await a('sources/' + id, {}, 'DELETE')
  assert.equal((await a('bootstrap')).stats.queries, 0)
})
test('guest registration preserves history, logout and re-login restore access', async () => {
  const a = browser()
  const guest = await a('bootstrap')
  const auth = { email: 'test@example.invalid', password: 'example-only-pass', name: 'Analyst' }
  const run = await a('ask', { question: 'Total revenue by product', source: 'demo' })
  await a('auth/register', auth)
  assert.equal((await a('bootstrap')).user.id, guest.user.id)
  await a('auth/logout', {})
  assert.notEqual((await a('bootstrap')).user.id, guest.user.id)
  await a('auth/login', { ...auth, password: 'invalid1234' }, 'POST', 401)
  await a('auth/login', auth)
  const saved = await a('runs?source=demo')
  assert.equal(saved[0].id, run.id)
  const replay = await a('ask', {
    question: run.question,
    source: 'demo',
    parent: run.id,
    replay: true,
  })
  assert.deepEqual(replay.result.rows, run.result.rows)
})
test('API requires established sessions and same-origin JSON write header', async () => {
  const a = browser()
  await a('ask', { source: 'demo', question: 'Total revenue' }, 'POST', 401)
  const r = await fetch(base + 'ask', { method: 'POST', body: '{}' })
  assert.equal(r.status, 403)
})
test('the owner only sees the sample store and their uploads, even with other app tables', async () => {
  const owner = browser()
  const { user } = await owner('bootstrap')
  await db.query('UPDATE qp_users SET owner=true WHERE id=$1', [user.id])
  await db.query('CREATE TABLE other_reports (city text, amount integer)')
  const { id } = await owner('import', {
    name: 'My report',
    headers: ['City', 'Amount'],
    rows: [
      ['Mumbai', 10],
      ['Pune', 12],
    ],
  })
  const info = await owner('bootstrap')
  assert.equal(info.user.owner, true)
  assert.deepEqual(
    info.sources.map((s) => s.id),
    ['demo', id]
  )
  for (const unknown of ['other_reports', 'pg:other_reports', 'qp_users']) {
    await owner('sources/' + encodeURIComponent(unknown), undefined, 'GET', 404)
    await owner('runs?source=' + encodeURIComponent(unknown), undefined, 'GET', 404)
    await owner('ask', { source: unknown, question: 'Total amount' }, 'POST', 404)
  }
  const run = await owner('ask', { source: id, question: 'Total amount' })
  assert.equal(run.result.rows[0].value, 22)
})
test('dashboard requests persist three non-date views and accept only server-defined suggestions', async () => {
  const a = browser()
  await a('bootstrap')
  const { id } = await a('import', {
    name: 'Sales per month',
    headers: ['Month', 'Sales'],
    rows: [
      ['January', 18],
      ['January', 4],
      ['February', 10],
    ],
  })
  const s = (await a('bootstrap')).sources.find((s) => s.id === id)
  for (const question of s.questions.slice(0, 3)) {
    const run = await a('ask', { source: id, question, dashboard: true })
    assert.equal(run.pinned, true)
    assert.equal(run.result.plan.group, 'month')
    assert.equal(run.result.plan.bucket, null)
  }
  await a('ask', { source: id, question: 'Custom question', dashboard: true }, 'POST', 400)
  assert.equal((await a('runs?source=' + id)).filter((r) => r.pinned).length, 3)
})

test('retrying an older summary respects access, keeps the pin and uses only saved rows', async (t) => {
  const a = browser(),
    b = browser()
  await a('bootstrap')
  await b('bootstrap')
  const original = globalThis.fetch
  const env = { ...process.env }
  t.after(() => {
    globalThis.fetch = original
    for (const key of [
      'AI_PROVIDER',
      'GROQ_API_KEY',
      'AI_OWNER_ONLY',
      'GROQ_MODEL',
      'EMBEDDING_MODE',
    ]) {
      if (key in env) process.env[key] = env[key]
      else delete process.env[key]
    }
  })
  Object.assign(process.env, {
    AI_PROVIDER: 'groq',
    GROQ_API_KEY: 'example',
    AI_OWNER_ONLY: 'false',
    GROQ_MODEL: 'llama-3.3-70b-versatile',
    EMBEDDING_MODE: 'local',
  })
  const inputs = []
  globalThis.fetch = async (url, req) => {
    if (url.startsWith(base)) return original(url, req)
    inputs.push(JSON.parse(req.body))
    return inputs.length === 1
      ? Response.json({ error: { code: 'model_decommissioned' } }, { status: 400 })
      : Response.json({
          choices: [
            { message: { content: '{"summary":"Pune leads.","followUp":"Count by city?"}' } },
          ],
        })
  }
  const { id } = await a('import', {
    name: 'Sales',
    headers: ['City', 'Revenue'],
    rows: [
      ['Pune', 42],
      ['Mumbai', 12],
    ],
  })
  const question = (await a('bootstrap')).sources.find((s) => s.id === id).questions[0]
  const run = await a('ask', { source: id, question, dashboard: true })
  assert.match(run.result.warning, /GROQ_MODEL/)
  await db.query(
    "UPDATE qp_runs SET result=jsonb_set(result,'{warning}',to_jsonb($1::text)) WHERE id=$2",
    ['The AI summary was unavailable. Showing calculated insights.', run.id]
  )
  const route = 'runs/' + run.id + '/summary'
  await b(route, {}, 'POST', 404)
  process.env.AI_OWNER_ONLY = 'true'
  await a(route, {}, 'POST', 409)
  process.env.AI_OWNER_ONLY = 'false'
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b'
  assert.equal(inputs.length, 1)
  const fixed = await a(route, { question: 'Fake', rows: [{ label: 'Fake', value: 500 }] })
  assert.equal(fixed.result.aiReport.summary, 'Pune leads.')
  assert.equal(fixed.result.aiReport.model, 'openai/gpt-oss-120b')
  assert.equal(fixed.result.warning, undefined)
  const sent = JSON.parse(inputs[1].messages[1].content)
  assert.equal(sent.question, question)
  assert.deepEqual(sent.rows, run.result.rows)
  await a(route, {}, 'POST', 409)
  assert.equal(inputs.length, 2)
  const history = await a('runs?source=' + id)
  assert.equal(history.length, 1)
  assert.equal(history[0].pinned, true)
  assert.equal(history[0].id, run.id)
  assert.deepEqual(history[0].result, fixed.result)
})
