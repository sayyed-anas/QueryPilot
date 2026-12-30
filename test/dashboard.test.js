import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { prepare, importTable, lookup } from '../server/sources.js'
import { openDb } from '../server/db.js'
import { analyze } from '../server/ai.js'
import { localPlan } from '../server/local.js'
let db, user
before(async () => {
  db = await openDb('', 'memory://')
  user = await db.one('insert into qp_users (id) values ($1) returning id', [randomUUID()])
})
after(async () => await db.close())
async function upload(headers, rows) {
  const id = await importTable(db, user, { name: 'Dashboard data', headers, rows })
  return lookup(db, user, id)
}
test('non-date fields that sound like time instructions can generate all three dashboard views', async () => {
  for (const [headers, rows] of [
    [
      ['Month', 'Sales'],
      [
        ['April', 6],
        ['April', 4],
        ['May', 3],
      ],
    ],
    [
      ['Year', 'Amount'],
      [
        ['FY26', 5],
        ['FY27', 7],
      ],
    ],
    [
      ['Date', 'Amount'],
      [
        ['03/04/2025', 30],
        ['04/05/2025', 90],
      ],
    ],
    [
      ['City', 'Monthly Income'],
      [
        ['Pune', 50],
        ['Mumbai', 100],
      ],
    ],
    [
      ['Trend', 'Daily count'],
      [
        ['Up', 20],
        ['Down', 8],
      ],
    ],
    [
      ['Day of Week', 'Quantity'],
      [
        ['Monday', 3],
        ['Tuesday', 4],
      ],
    ],
    [
      ['Year', 'Sales'],
      [
        [2024, 33],
        [2025, 45],
      ],
    ],
    [['Region'], [['East'], ['West']]],
    [['Profit'], [[17], [900]]],
  ]) {
    const s = await upload(headers, rows)
    assert.ok(!Object.values(s.columns).includes('date'))
    assert.ok(s.questions.length >= 3)
    const views = []
    for (const q of s.questions.slice(0, 3)) {
      const { result } = await analyze(db, user, s, q)
      assert.equal(result.plan.bucket, null, q)
      assert.equal(result.plan.days, null, q)
      assert.ok(result.rows.length, q)
      views.push(result.rows)
    }
    if (headers[0] === 'Year') assert.equal(views[0][0].label, String(rows[1][0]))
    if (headers[0] === 'Month')
      assert.deepEqual(
        views.map((v) => v.find((r) => r.label === 'April').value),
        [10, 2, 5]
      )
  }
})
test('free-form questions treat field names as data and reject genuine trends without a date', () => {
  const s = { kind: 'Upload', columns: { monthly_income: 'number', city: 'text', month: 'text' } }
  const plan = localPlan('Show total monthly income by city', s)
  assert.equal(plan.group, 'city')
  assert.equal(plan.metric, 'monthly_income')
  assert.equal(plan.bucket, null)
  assert.equal(localPlan('Sum monthly income by month', s).group, 'month')
  assert.throws(() => localPlan('Show a trend of monthly income', s), /YYYY-MM-DD/)
})
test('calendar fields generate monthly series with correct totals across a month boundary', async () => {
  const s = await upload(
    ['Order Date', 'Revenue'],
    [
      ['31/01/2026', 4],
      ['01/02/2026', 3],
      ['20/02/2026', 6],
    ]
  )
  assert.equal(s.columns.order_date, 'date')
  const { result } = await analyze(db, user, s, s.questions[0])
  assert.equal(result.plan.bucket, 'month')
  assert.deepEqual(result.rows, [
    { label: '2026-01-01', value: 4 },
    { label: '2026-02-01', value: 9 },
  ])
})
test('date inference preserves ambiguous or invalid values and normalizes clear formats', () => {
  const dates = (values) =>
    prepare({ name: 'Dates', headers: ['Date'], rows: values.map((v) => [v]) })
  assert.deepEqual(dates(['2024/2/29', ' 2024/3/1 ', null]).data, [
    { date: '2024-02-29' },
    { date: '2024-03-01' },
    { date: null },
  ])
  assert.deepEqual(dates(['12/27/2025', '01/02/2026']).data, [
    { date: '2025-12-27' },
    { date: '2026-01-02' },
  ])
  for (const values of [
    ['01/02/2026'],
    ['2025-02-29'],
    ['13/01/2025', '01/14/2025'],
    ['Jan', 'Feb'],
    ['2025-12-31', 'Unknown'],
  ]) {
    const data = dates(values)
    assert.equal(data.columns.date, 'text')
    assert.deepEqual(
      data.data.map((r) => r.date),
      values
    )
  }
})
test('pre-existing text dates remain categories, even with a model enabled', async (t) => {
  const s = await upload(['Date', 'Revenue'], [['No date', 1]])
  const old = globalThis.fetch
  t.after(() => {
    globalThis.fetch = old
    delete process.env.AI_PROVIDER
    delete process.env.GROQ_API_KEY
  })
  process.env.AI_PROVIDER = 'groq'
  process.env.GROQ_API_KEY = 'placeholder'
  const calls = []
  globalThis.fetch = async (url, request) => {
    calls.push(JSON.parse(request.body).messages[0].content)
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({ summary: 'One row.', followUp: 'Count rows by date' }),
          },
        },
      ],
    })
  }
  const { result } = await analyze(db, user, s, s.questions[0])
  assert.equal(result.plan.group, 'date')
  assert.equal(result.plan.bucket, null)
  assert.equal(calls.length, 1)
  assert.match(calls[0], /BI analyst/)
  assert.ok(result.aiReport.summary)
})
