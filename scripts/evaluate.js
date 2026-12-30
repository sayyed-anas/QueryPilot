// Synthetic-only evaluation. Local mode cannot spend provider credits.
import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { analyze, provider } from '../server/ai.js'
import { openDb } from '../server/db.js'
import { demo } from '../server/demo.js'
const ai = process.argv.includes('--ai')
if (!ai) process.env.AI_PROVIDER = 'local'
const user = { id: randomUUID(), owner: true }
const mode = provider(user)
if (ai && mode === 'local') throw new Error('Set AI_PROVIDER and its API key first.')
const db = await openDb('', 'memory://')
const cases = [
  ['Total revenue', 'select sum(revenue) value from qp_sales'],
  [
    'Average order value by channel',
    'select channel as label,avg(revenue) value from qp_sales group by channel',
  ],
  [
    'How many customers by region?',
    'select region as label,count(distinct customer_id) value from qp_sales group by region',
  ],
  [
    'Top 5 products by revenue in the last 6 months',
    `select product label,sum(revenue) value from qp_sales where ordered_at> (select max(ordered_at)-180 from qp_sales) group by product order by value desc limit 5`,
  ],
  [
    'Top 3 channels by profit',
    'select channel label,sum(profit) value from qp_sales group by channel order by value desc limit 3',
  ],
  ['Orders by region', 'select region label,count(*) value from qp_sales group by region'],
  [
    'Profit in the West region by category',
    "select category label,sum(profit) value from qp_sales where region='West' group by category",
  ],
  [
    'Daily revenue for the last 7 days',
    'select ordered_at::text label,sum(revenue) value from qp_sales where ordered_at>(select max(ordered_at)-7 from qp_sales) group by ordered_at',
  ],
  [
    'Total quantity by category',
    'select category label,sum(quantity) value from qp_sales group by category',
  ],
  [
    'Revenue by region for the last 30 days',
    'select region label,sum(revenue) value from qp_sales where ordered_at>(select max(ordered_at)-30 from qp_sales) group by region',
  ],
  [
    'Lowest 2 products by average revenue',
    'select product label,avg(revenue) value from qp_sales group by product order by value asc limit 2',
  ],
  [
    'Total profit where channel = Online store',
    "select sum(profit) value from qp_sales where channel='Online store'",
  ],
]
const normalize = (rows) =>
  JSON.stringify(
    rows
      .map((r) => [r.label || 'Overall', Number(r.value).toFixed(3)])
      .sort((a, b) => a[0].localeCompare(b[0]))
  )
let passed = 0,
  elapsed = 0,
  tokens = 0
try {
  await db.query('insert into qp_users (id) values ($1)', [user.id])
  for (const [q, sql] of cases) {
    try {
      const { result } = await analyze(db, user, demo, q)
      const actual = normalize(result.rows),
        expected = normalize((await db.query(sql)).rows)
      const match = actual === expected && result.engine === mode
      if (match) passed++
      elapsed += result.elapsed
      tokens += result.usage.input + result.usage.output
      console.log(match ? 'PASS' : 'FAIL', q, '(' + result.elapsed + ' ms, ' + result.engine + ')')
      if (!match) console.log({ actual, expected })
    } catch (err) {
      console.log('FAIL', q, err.public ? err.message : 'Execution failed')
    }
  }
  console.log(
    mode +
      ' | ' +
      passed +
      '/' +
      cases.length +
      ' execution matches | ' +
      elapsed +
      ' ms total | ' +
      tokens +
      ' chat tokens'
  )
  if (passed !== cases.length) process.exitCode = 1
} finally {
  await db.close()
}
