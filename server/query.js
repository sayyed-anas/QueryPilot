import { z } from 'zod'
import { fail } from './db.js'

const planSchema = z
  .object({
    aggregate: z.enum(['sum', 'avg', 'count', 'distinct', 'min', 'max']),
    metric: z.string().nullable().default(null),
    group: z.string().nullable().default(null),
    bucket: z.enum(['day', 'week', 'month', 'year']).nullable().default(null),
    days: z.number().int().min(1).max(3650).nullable().default(null),
    date: z.string().nullable().default(null),
    filters: z
      .array(
        z
          .object({
            column: z.string(),
            op: z.enum(['=', '>', '<', '>=', '<=', '<>']),
            value: z.union([z.string().max(150), z.number()]),
          })
          .strict()
      )
      .max(5)
      .default([]),
    order: z.enum(['asc', 'desc', 'time']).default('desc'),
    limit: z.number().int().min(1).max(100).default(30),
    comparison: z.boolean().default(false),
  })
  .strict()
export const label = (s) => s?.replaceAll('_', ' ') || 'rows'
const quote = (s) => '"' + s.replaceAll('"', '""') + '"'
export function validate(plan, source) {
  const check = planSchema.safeParse(plan)
  if (!check.success) throw fail('Unsupported analysis. Try one metric and one grouping column.')
  const p = check.data,
    c = source.columns
  function col(k, type) {
    if (!k || !Object.hasOwn(c, k) || (type && c[k] !== type))
      throw fail('Choose a valid ' + (type || 'dataset') + ' column for this operation.')
  }
  if (p.aggregate === 'count') p.metric = null
  else col(p.metric, p.aggregate === 'distinct' ? null : 'number')
  if (p.group !== null) col(p.group)
  if (p.bucket) {
    col(p.group, 'date')
    p.order = 'time'
  } else if (p.order === 'time') throw fail('Time order requires a time bucket.')
  if (p.comparison) {
    if (p.bucket) throw fail('Use a category or overall total to compare periods.')
    p.days ??= 30
  }
  if (p.days || p.date) col(p.date, 'date')
  for (const f of p.filters) {
    col(f.column)
    if (c[f.column] === 'number' && !Number.isFinite(+f.value))
      throw fail('Expected a numeric filter.')
  }
  return p
}
// No SQL from clients or model output is executed. Only validated identifiers,
// enumerated operations and parameter references enter the compiled SELECT.
export function relation(source, bind) {
  if (source.kind === 'Upload') {
    const fields = Object.entries(source.columns).map(
      ([k, t]) =>
        `(data->>'${k.replaceAll("'", "''")}')::${{ number: 'numeric', date: 'date', text: 'text' }[t]} AS ${quote(k)}`
    )
    return (
      '(SELECT ' +
      fields.join(', ') +
      ' FROM qp_data WHERE source_id = ' +
      bind(source.id) +
      '::uuid) AS imported'
    )
  }
  if (source.id === 'demo' && source.kind === 'Sample data') return '"qp_sales"'
  throw fail('Only the sample store and uploaded files are available.', 404)
}
export function compile(input, source) {
  const p = validate(input, source),
    params = []
  const bind = (v) => {
    params.push(v)
    return '$' + params.length
  }
  const table = relation(source, bind)
  const metric = p.metric ? quote(p.metric) : '*'
  const fn =
    p.aggregate === 'distinct'
      ? 'COUNT(DISTINCT ' + metric + ')'
      : p.aggregate.toUpperCase() + '(' + metric + ')'
  let group = p.group ? quote(p.group) : null
  if (p.bucket) group = `date_trunc('${p.bucket}', ${group})::date`
  const where = p.filters.map((f) =>
    source.columns[f.column] === 'text'
      ? `lower(${quote(f.column)}::text) ${f.op} lower(${bind(String(f.value))}::text)`
      : `${quote(f.column)} ${f.op} ${bind(f.value)}`
  )
  let select = fn + ' AS value'
  if (p.days) {
    const d = quote(p.date) + '::date'
    const anchor = '(SELECT MAX(' + d + ') FROM ' + table + ')'
    const split = anchor + ' - ' + bind(p.days) + '::int'
    if (p.comparison) {
      select = `COALESCE(${fn} FILTER (WHERE ${d} > ${split}), 0) AS value,\n       COALESCE(${fn} FILTER (WHERE ${d} <= ${split}), 0) AS previous`
      where.push(d + ' > ' + anchor + ' - ' + bind(2 * p.days) + '::int')
    } else where.push(d + ' > ' + split)
  }
  const sql =
    'SELECT ' +
    (group ? group + '::text AS label,\n       ' : '') +
    select +
    '\nFROM ' +
    table +
    (where.length ? '\nWHERE ' + where.join('\n  AND ') : '') +
    (group
      ? '\nGROUP BY 1\nORDER BY ' +
        (p.order === 'time' ? '1 ASC' : '2 ' + p.order.toUpperCase() + ' NULLS LAST, 1 ASC')
      : '') +
    '\nLIMIT ' +
    bind(p.limit)
  return { sql, params, plan: p }
}
export async function execute(db, source, plan) {
  const built = compile(plan, source)
  const result = await db.read(built.sql, built.params)
  const rows = result.rows.map((r) => ({
    label: String(r.label ?? (built.plan.group ? 'Unspecified' : 'Overall')).slice(0, 160),
    value: r.value === null ? null : Number(r.value),
    ...(r.previous !== undefined ? { previous: Number(r.previous) } : {}),
  }))
  if (
    rows.some(
      (r) =>
        (r.value !== null && !Number.isFinite(r.value)) ||
        ('previous' in r && !Number.isFinite(r.previous))
    )
  )
    throw fail('Result is outside the supported numeric range.')
  return { ...built, rows }
}
export async function preview(db, source) {
  const params = [],
    table = relation(source, (v) => {
      params.push(v)
      return '$' + params.length
    })
  const cols = Object.keys(source.columns).map((k) => `left(${quote(k)}::text,200) AS ${quote(k)}`)
  return (await db.read('SELECT ' + cols.join(', ') + ' FROM ' + table + ' LIMIT 8', params)).rows
}
