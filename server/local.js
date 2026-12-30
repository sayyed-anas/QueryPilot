import { fail } from './db.js'
import { label } from './query.js'
import { suggestedPlan, isCategory } from './sources.js'
const contains = (q, name) =>
  (' ' + q + ' ').includes(' ' + name + ' ') || (' ' + q + ' ').includes(' ' + name + 's ')
const units = { day: 1, week: 7, month: 30, year: 365 }
export function localPlan(question, source, prior) {
  const suggestion = !prior && suggestedPlan(source, question)
  if (suggestion) return suggestion
  const explicit = question.match(
    /\bwhere\s+([a-zA-Z0-9_]+)\s*(>=|<=|<>|=|>|<|is\b)\s*['"]?([^'"]+?)['"]?\s*$/i
  )
  if (!explicit && /\bwhere\b/i.test(question))
    throw fail('Use a condition like WHERE city = Pune at the end of the query.')
  const q = (explicit ? question.slice(0, explicit.index) : question)
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (/\b(delete|drop|update|alter|insert|truncate|grant|create|execute)\b/.test(q))
    throw fail('Only read-only analysis questions are supported.')
  const cols = Object.keys(source.columns),
    kind = (k) => source.columns[k]
  const follow =
    prior &&
    /^(and |now |how about|what about|by |instead|break |show (that|it|this)|same |only |for |group |split |filter |do (that|it)|make )/.test(
      q
    )
  const p = follow
    ? structuredClone(prior)
    : {
        aggregate: 'sum',
        group: null,
        metric: null,
        filters: [],
        days: null,
        limit: 30,
        comparison: false,
      }
  if (explicit) {
    const [, key, op, value] = explicit
    const column = cols.find((c) => c.toLowerCase() === key.toLowerCase())
    if (!column) throw fail('The filter column does not exist in this dataset.')
    p.filters = [
      ...p.filters.filter((f) => f.column !== column),
      { column, op: op.toLowerCase() === 'is' ? '=' : op, value: value.trim() },
    ]
  }
  const date = cols.find((k) => kind(k) === 'date')
  const matches = cols
    .filter((k) => contains(q, label(k).toLowerCase()))
    .sort((a, b) => b.length - a.length)
  let dim = matches.find((k) => isCategory(source.columns, k))
  const requestedGroup = q.match(/\b(?:by|per|each) (.+)$/)?.[1]
  if (requestedGroup) {
    const named = matches.find(
      (c) => requestedGroup.startsWith(label(c).toLowerCase()) && isCategory(source.columns, c)
    )
    if (named) dim = named
  }
  let metric = matches.find((k) => kind(k) === 'number' && !isCategory(source.columns, k))
  const sample = source.id === 'demo'
  if (sample) {
    if (/\b(sales|revenue|income|turnover|order value|aov|best selling)\b/.test(q))
      metric = 'revenue'
    if (/\bprofits?\b/.test(q)) metric = 'profit'
    if (/\b(units|quantity|items sold)\b/.test(q)) metric = 'quantity'
    if (/\bcategor(y|ies)\b/.test(q) && (!dim || requestedGroup?.startsWith('categor')))
      dim = 'category'
    if (/\b(area|location)s?\b/.test(q)) dim = 'region'
    if (/\b(top|bottom|highest|lowest|best) (\d+ )?customers?\b|by customer/.test(q))
      dim = 'customer_id'
    if (/\bproducts?\b/.test(q) && (!dim || !requestedGroup)) dim = 'product'
    if (/\bchannels?\b/.test(q) && (!dim || !requestedGroup)) dim = 'channel'
    for (const [column, values] of Object.entries({
      region: ['North', 'South', 'East', 'West'],
      channel: ['Online store', 'Marketplace', 'Retail stores', 'Social media'],
      category: ['Audio', 'Home', 'Lifestyle', 'Wearables', 'Accessories'],
    })) {
      const value = values.find((v) => contains(q, v.toLowerCase()))
      if (value)
        p.filters = [...p.filters.filter((f) => f.column !== column), { column, op: '=', value }]
    }
  }
  const counting = /\b(count|number of|how many|rows?|records?)\b/.test(q)
  const unique = matches.find((k) => kind(k) === 'text')
  const distinct = sample && /\bcustomers?\b/.test(q) && dim !== 'customer_id' && !metric
  const orders = sample && /\borders?\b/.test(q) && !metric
  const avg = /\b(avg|average|mean|aov)\b/.test(q)
  if (/\b(unique|distinct)\b/.test(q) && unique && !distinct) {
    p.aggregate = 'distinct'
    p.metric = unique
    dim = matches.find((k) => kind(k) === 'text' && k !== unique)
  } else if (distinct) {
    p.aggregate = 'distinct'
    p.metric = 'customer_id'
  } else if (counting || orders) {
    p.metric = null
    p.aggregate = 'count'
  } else if (metric) {
    p.metric = metric
    p.aggregate = avg
      ? 'avg'
      : /\b(max|maximum)\b/.test(q)
        ? 'max'
        : /\b(min|minimum)\b/.test(q)
          ? 'min'
          : 'sum'
  } else if (!follow && (dim || p.filters.length) && sample) {
    p.metric = 'revenue'
  } else if (!follow)
    throw fail(
      'Try a total, average, or row count using one of the listed column names. Enable Groq or Gemini for more complex wording.'
    )
  if (dim) {
    p.group = dim
    p.bucket = null
  }
  // Separate date instructions from literal field names like monthly_income,
  // day_of_week and trend. A text column called Month is a category.
  let timeWords = ' ' + q + ' '
  if (!sample) {
    for (const key of matches) {
      if (kind(key) === 'date') continue
      const column = ' ' + label(key).toLowerCase()
      if (/^ (day|month|year|week)$/.test(column)) {
        timeWords = timeWords.replaceAll('by' + column + ' ', 'by field ')
      } else
        timeWords = timeWords
          .replaceAll(column + ' ', ' field ')
          .replaceAll(column + 's ', ' field ')
    }
  }
  const window = timeWords.match(
    /(?:past|last|previous|over|for) (?:the )?(?:(\d+) )?(day|week|month|year)s?\b/
  )
  if (window) p.days = Number(window[1] || 1) * units[window[2]]
  if (timeWords.includes('all time')) p.days = null
  if (date) p.date = date
  const unit = timeWords.match(
    /\b(daily|weekly|monthly|yearly)\b|(?:by |per |each )(day|week|month|year|date)\b/
  )
  if (
    unit ||
    /\b(trends?|over time|time series)\b/.test(timeWords) ||
    (!dim && matches.includes(date))
  ) {
    if (!date)
      throw fail(
        'No date column was detected. Try a category breakdown or import dates in YYYY-MM-DD format for a time series.'
      )
    p.group = matches.find((k) => kind(k) === 'date') || date
    p.bucket =
      { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', date: 'day' }[
        unit?.[1] || unit?.[2]
      ] ||
      unit?.[2] ||
      (p.days && p.days <= 90 ? 'day' : 'month')
    p.limit = 100
    if (p.bucket === 'day' && !p.days) p.days = 30
  }
  const rank = q.match(
    /\b(?:top|bottom|highest|lowest|first|last) (\d+)(?!\d)(?! (?:days?|months?|years?|weeks?))/
  )
  if (rank) p.limit = Math.min(+rank[1], 100)
  if (!rank && /which .*(highest|lowest|most|least)/.test(q)) p.limit = 1
  if (!follow || dim || rank) p.order = /bottom|lowest|least|ascending/.test(q) ? 'asc' : 'desc'
  if (
    /\b(why|declined?|decreased?|dropped|growth|grew|change|versus|vs)\b|compare .*previous/.test(
      timeWords
    )
  ) {
    p.comparison = true
    p.days ??= 30
    if (!p.group && sample) p.group = 'channel'
  }
  if (p.bucket) p.comparison = false
  if (!date && (p.days || p.comparison))
    throw fail('A date range needs a date column. Try a total or a breakdown by category instead.')
  if (!p.bucket && p.order === 'time') p.order = 'desc'
  if (
    sample &&
    /\b(country|countries|employees|staff|vendors|users|refunds|visits|clicks|returns|churn|subscribers)\b/.test(
      q
    )
  )
    throw fail(
      'That information is not in the sample store. Try orders, profit, revenue or customers.'
    )
  if (
    requestedGroup &&
    !dim &&
    !p.bucket &&
    !/^(revenue|profit|sales|order|customer|quantity|total|avg|average|count|date|month|day|year|week)/.test(
      requestedGroup
    )
  )
    throw fail('Check the column to group by.')
  return p
}
