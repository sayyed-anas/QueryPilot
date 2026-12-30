import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { fail } from './db.js'
import { demo } from './demo.js'
const cell = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()])
const upload = z.object({
  name: z.string().trim().min(1).max(80),
  headers: z.array(z.string().max(120)).min(1).max(40),
  rows: z.array(z.array(cell).max(40)).min(1).max(5000),
})
// Infer one format for the whole column. When 03/04/2026 could mean either
// March 4 or April 3 and nothing else disambiguates it, preserve the labels.
function calendarDay(year, month, day) {
  const iso = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0')
  return year !== '0000' &&
    Number.isFinite(Date.parse(iso)) &&
    new Date(iso).toISOString().slice(0, 10) === iso
    ? iso
    : null
}
function dateParser(samples) {
  const formats = [
    (s) => {
      const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
      return m && calendarDay(m[1], m[2], m[3])
    },
    ...[true, false].map((dayFirst) => (s) => {
      const m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
      return m && calendarDay(m[3], m[dayFirst ? 2 : 1], m[dayFirst ? 1 : 2])
    }),
  ]
  const valid = formats.filter((parse) => samples.every((s) => parse(s)))
  return valid.length === 1 ? valid[0] : null
}
export function prepare(input) {
  const { name, headers, rows } = upload.parse(input)
  const names = headers.map(
    (s, i) =>
      s
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 50) || 'col_' + (i + 1)
  )
  if (new Set(names).size !== names.length) throw fail('Give every column a unique header.')
  if (rows.some((r) => r.length > names.length))
    throw fail('Check the number of cells in each row.')
  const parsedDates = new Map()
  const columns = Object.fromEntries(
    names.map((n, i) => {
      const values = rows.map((r) => String(r[i] ?? '').trim()).filter(Boolean)
      if (!values.length) return [n, 'text']
      if (values.every((v) => /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v) && Number.isFinite(+v)))
        return [n, 'number']
      const parse = dateParser(values)
      if (parse) parsedDates.set(i, parse)
      return [n, parse ? 'date' : 'text']
    })
  )
  const data = rows.map((row) =>
    Object.fromEntries(
      names.map((n, i) => {
        const value = String(row[i] ?? '')
        const parse = parsedDates.get(i)
        return [n, !value.trim() ? null : parse ? parse(value.trim()) : value]
      })
    )
  )
  return { name, columns, data }
}
export async function importTable(db, user, body) {
  const { name, columns, data } = prepare(body),
    id = randomUUID()
  if (+(await db.one('select count(*) n from qp_sources where user_id=$1', [user.id])).n >= 15)
    throw fail('Remove an upload before adding another. Limit 15.')
  await db.transaction(async (tx) => {
    await tx.query('INSERT INTO qp_sources(id,user_id,name,columns,size) VALUES ($1,$2,$3,$4,$5)', [
      id,
      user.id,
      name,
      JSON.stringify(columns),
      data.length,
    ])
    await tx.query('INSERT INTO qp_data SELECT $1, value FROM jsonb_array_elements($2::jsonb)', [
      id,
      JSON.stringify(data),
    ])
  })
  return id
}
// Calendar labels can be numbers (e.g. Year = 2026) without being complete dates.
export function isCategory(columns, k) {
  return (
    columns[k] === 'text' ||
    (columns[k] === 'number' && /^(?:day|month|year|week|quarter|fiscal_year|day_of_week)$/.test(k))
  )
}
// Generate the visible question and its validated plan together. Never infer
// a time axis from the name of an uploaded column, even with a cloud model.
export function dashboardPlans(columns) {
  const cols = Object.keys(columns)
  const numbers = cols.filter(
    (k) => columns[k] === 'number' && !isCategory(columns, k) && !/(^|_)id$/.test(k)
  )
  const metric = numbers.find((k) => /^(revenue|sales|amount|profit|price)$/.test(k)) || numbers[0]
  const dimensions = cols.filter((k) => isCategory(columns, k))
  const date = cols.find((k) => columns[k] === 'date')
  const dim =
    dimensions.find((k) =>
      /^(category|city|region|channel|department|product|status|country|type|plan)$/.test(k)
    ) || dimensions[0]
  const second = dimensions.find((k) => k !== dim)
  const plans = new Map()
  const add = (question, plan) => plans.set(question, plan)
  if (metric && dim) add('Total ' + metric + ' by ' + dim, { aggregate: 'sum', metric, group: dim })
  if (date) {
    const series = { group: date, date, bucket: 'month', limit: 100 }
    if (metric) add('Monthly ' + metric + ' by ' + date, { ...series, aggregate: 'sum', metric })
    else add('Monthly row count by ' + date, { ...series, aggregate: 'count' })
  }
  if (dim) add('Count rows by ' + dim, { aggregate: 'count', group: dim })
  if (second) add('Count rows by ' + second, { aggregate: 'count', group: second })
  if (metric && dim)
    add('Average ' + metric + ' by ' + dim, { aggregate: 'avg', metric, group: dim })
  if (metric && date)
    add('Monthly row count by ' + date, {
      aggregate: 'count',
      group: date,
      date,
      bucket: 'month',
      limit: 100,
    })
  if (metric) {
    add('Average ' + metric, { aggregate: 'avg', metric })
    add('Total ' + metric, { aggregate: 'sum', metric })
    add('Maximum ' + metric, { aggregate: 'max', metric })
  }
  if (dim) add('Count distinct ' + dim, { aggregate: 'distinct', metric: dim })
  if (!dim && !metric) {
    const field = date || cols[0]
    if (!date) add('Count rows by ' + field, { aggregate: 'count', group: field })
    add('Count distinct ' + field, { aggregate: 'distinct', metric: field })
  }
  add('How many rows are there?', { aggregate: 'count' })
  return plans
}
export function suggestedPlan(source, question) {
  if (source.kind !== 'Upload') return
  return dashboardPlans(source.columns).get(question)
}
function suggest(s) {
  return { ...s, questions: [...dashboardPlans(s.columns).keys()] }
}
export async function sources(db, user) {
  const uploads = (
    await db.query(
      'SELECT id,name,columns,size FROM qp_sources WHERE user_id=$1 ORDER BY created_at DESC',
      [user.id]
    )
  ).rows
  return [demo, ...uploads.map((s) => suggest({ ...s, kind: 'Upload' }))]
}
export async function lookup(db, user, id) {
  if (id === 'demo') return demo
  if (!z.uuid().safeParse(id).success) throw fail('Data source not found in this workspace.', 404)
  const s = (await sources(db, user)).find((s) => s.id === id)
  if (!s) throw fail('Data source not found in this workspace.', 404)
  return s
}
