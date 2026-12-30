// Each record is one synthetic order, priced in USD. UTC avoids machine-specific shifts.
export const day = (distance = 0, anchor = new Date()) =>
  new Date(+new Date(anchor) - distance * 86400000).toISOString().slice(0, 10)
export const demo = {
  id: 'demo',
  name: 'Northstar Store',
  kind: 'Sample data',
  columns: {
    order_id: 'number',
    ordered_at: 'date',
    customer_id: 'text',
    product: 'text',
    category: 'text',
    region: 'text',
    channel: 'text',
    quantity: 'number',
    revenue: 'number',
    profit: 'number',
  },
  questions: [
    'Show daily revenue over the last 30 days',
    'Top 5 products by revenue in the last 6 months',
    'Compare orders by region',
    'Which channel has the highest profit?',
    'Show monthly revenue for the last 12 months',
    'Average order value by category',
  ],
}
const catalog = [
  ['Studio Headphones', 'Audio', 149],
  ['AirLite Earbuds', 'Audio', 79],
  ['Orbit Smartwatch', 'Wearables', 169],
  ['Mechanical Keyboard', 'Accessories', 99],
  ['Arc Desk Lamp', 'Home', 65],
  ['Everyday Backpack', 'Lifestyle', 85],
  ['Mini Bluetooth Speaker', 'Audio', 49],
  ['Wireless Mouse', 'Accessories', 42],
  ['USB-C Hub', 'Accessories', 59],
  ['Travel Mug', 'Lifestyle', 32],
  ['Fitness Band', 'Wearables', 69],
  ['Laptop Stand', 'Home', 54],
]
export const channels = ['Online store', 'Marketplace', 'Retail stores', 'Social media']
export function generate(anchor) {
  let seed = 92545
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const rows = []
  const shape = [
    31, 38, 35, 43, 52, 47, 40, 44, 39, 50, 63, 57, 50, 54, 45, 49, 61, 70, 61, 55, 60, 56, 64, 75,
    69, 64, 67, 80, 73, 87,
  ]
  for (let i = 364; i >= 0; i--) {
    const count =
      i < 30 ? shape[29 - i] : Math.round(43 - i * 0.045 + rand() * 17 + Math.sin(i * 0.68) * 6)
    for (let j = 0; j < count; j++) {
      const [product, category, price] = catalog[Math.floor(rand() ** 1.25 * catalog.length)]
      const r = rand(),
        quantity = rand() > 0.88 ? 2 : 1
      const revenue = +(
        quantity *
        price *
        (i < 30 ? 0.84 + rand() * 0.13 : 0.91 + rand() * 0.09)
      ).toFixed(2)
      rows.push([
        rows.length + 1,
        day(i, anchor),
        'C' + (1000 + Math.floor(rand() * (i < 30 ? 2400 : 2600))),
        product,
        category,
        ['North', 'West', 'East', 'South'][Math.floor(rand() * 4)],
        channels[r < 0.465 ? 0 : r < 0.735 ? 1 : r < 0.895 ? 2 : 3],
        quantity,
        revenue,
        +(revenue * (0.12 + rand() * 0.3)).toFixed(2),
      ])
    }
  }
  return rows
}
export async function overview(db, days) {
  const { anchor } = await db.one('select max(ordered_at)::text anchor from qp_sales')
  const from = day(days - 1, anchor),
    previous = day(days * 2 - 1, anchor)
  const { rows } = await db.query(
    `SELECT ordered_at::text AS date, product, category, channel, customer_id, quantity,revenue::float8
  FROM qp_sales WHERE ordered_at >= $1 ORDER BY ordered_at,order_id`,
    [previous]
  )
  const totals = () => ({ revenue: 0, orders: 0, customers: new Set() })
  const add = (group, row) => {
    group.revenue += row.revenue
    group.orders++
    group.customers.add(row.customer_id)
  }
  const values = (g) => ({
    revenue: +g.revenue.toFixed(2),
    orders: g.orders,
    customers: g.customers.size,
    average: +(g.revenue / (g.orders || 1)).toFixed(2),
  })
  const now = totals(),
    before = totals(),
    daily = {},
    sources = {},
    products = {}
  for (const row of rows) {
    add((daily[row.date] ??= totals()), row)
    if (row.date < from) {
      add(before, row)
      continue
    }
    add(now, row)
    sources[row.channel] = (sources[row.channel] ?? 0) + row.revenue
    const p = (products[row.product] ??= {
      name: row.product,
      category: row.category,
      revenue: 0,
      units: 0,
      orders: 0,
    })
    p.revenue += row.revenue
    p.units += row.quantity
    p.orders++
  }
  const trend = Object.keys(daily)
    .slice(-days)
    .map((date) => ({ date, ...values(daily[date]), previous: values(daily[day(days, date)]) }))
  return {
    from,
    anchor,
    days,
    now: values(now),
    before: values(before),
    trend,
    channels: channels.map((name) => ({ name, value: +sources[name].toFixed(2) })),
    products: Object.values(products).sort((a, b) => b.revenue - a.revenue),
  }
}
