import React, { useState } from 'react'
import {
  CalendarDays,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  ShoppingBag,
  UsersRound,
  CircleDollarSign,
  Wallet,
  PinOff,
  ChartNoAxesCombined,
  Headphones,
  Watch,
  Keyboard,
  Package,
  Mouse,
} from 'lucide-react'
import { Ask, Select, Stars, fmt, date, money, ExportMenu, IconButton } from './ui'
import { Trend, Sparkline, Channels, ResultChart } from './charts'
const metrics = [
  ['revenue', 'Total revenue', CircleDollarSign, '#7652f5'],
  ['orders', 'Total orders', ShoppingBag, '#219dca'],
  ['customers', 'Customers', UsersRound, '#10b790'],
  ['average', 'Avg. order value', Wallet, '#f39a38'],
]
export function change(a, b) {
  return b ? ((a - b) * 100) / b : 0
}
function Metric({ item, data }) {
  const [key, title, Icon, color] = item,
    delta = change(data.now[key], data.before[key]),
    positive = delta >= 0
  const Arrow = positive ? ArrowUpRight : ArrowDownRight
  const values = data.trend.map((d) => d[key])
  const points = values.filter(
    (v, i) => i % Math.ceil(values.length / 22) === 0 || i === values.length - 1
  )
  return (
    <div className="card metric">
      <div className="metricName">
        <span style={{ background: color + '17', color }}>
          <Icon size={17} />
        </span>
        {title}
      </div>
      <strong>
        {key === 'revenue'
          ? money(data.now[key])
          : key === 'average'
            ? money(data.now[key], 2)
            : fmt(data.now[key])}
      </strong>
      <div
        className={'delta ' + (positive ? '' : 'negative')}
        title={'Previous period: ' + fmt(data.before[key], 2)}
      >
        <Arrow size={14} strokeWidth={2.4} />
        {Math.abs(delta).toFixed(1)}%
      </div>
      <Sparkline color={color} data={points} />
    </div>
  )
}
export function findings(data) {
  const peak = data.trend.reduce((a, b) => (a.revenue > b.revenue ? a : b))
  const top = data.products[0]
  const pct = change(data.now.average, data.before.average)
  return [
    'Revenue peaked on ' + date(peak.date) + ' at ' + money(peak.revenue) + '.',
    top.name +
      ' led sales with ' +
      money(top.revenue) +
      ', accounting for ' +
      fmt((top.revenue * 100) / data.now.revenue, 1) +
      '% of revenue.',
    'Average order value ' +
      (pct < 0 ? 'fell' : 'rose') +
      ' ' +
      Math.abs(pct).toFixed(1) +
      '% compared with the previous ' +
      data.days +
      ' days.',
  ]
}
function Products({ ctx, data }) {
  const [all, setAll] = useState(false)
  return (
    <section className="card products">
      <div className="row justify-between mb-3">
        <h2>Top products</h2>
        <button className="link" onClick={() => setAll(!all)}>
          {all ? 'Show less' : 'View all'} <ArrowRight size={14} />
        </button>
      </div>
      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <th>Product name</th>
              <th>Units sold</th>
              <th>Revenue</th>
            </tr>
          </thead>
          <tbody>
            {data.products.slice(0, all ? 12 : 5).map((p, i) => {
              const name = p.name,
                Icon =
                  name.includes('Headphones') || name.includes('Earbuds')
                    ? Headphones
                    : name.includes('Watch') || name.includes('Smartwatch')
                      ? Watch
                      : name.includes('Keyboard')
                        ? Keyboard
                        : name.includes('Mouse')
                          ? Mouse
                          : Package
              return (
                <tr key={p.name}>
                  <td>
                    <span className="row gap-3">
                      <span className={'productIcon tint' + (i % 4)}>
                        <Icon size={17} />
                      </span>
                      {p.name}
                    </span>
                  </td>
                  <td>{fmt(p.units)}</td>
                  <td>{money(p.revenue, 2)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
function Pins({ ctx }) {
  const pins = ctx.runs.filter((r) => r.pinned)
  if (!pins.length) return null
  return (
    <div className="pins">
      {pins.map((r) => (
        <div key={r.id} className="card p-5">
          <div className="row justify-between gap-3">
            <button className="pinTitle" onClick={() => ctx.open(r)}>
              {r.question}
            </button>
            <IconButton title="Unpin" onClick={() => ctx.update(r.id, { pinned: false })}>
              <PinOff size={16} />
            </IconButton>
          </div>
          <ResultChart mini result={r.result} type={r.result.plan.bucket ? 'line' : 'bar'} />
          <p className="muted">{r.result.insight}</p>
        </div>
      ))}
    </div>
  )
}
export function Overview({ ctx }) {
  const { data, source } = ctx
  const pinCount = ctx.runs.filter((r) => r.pinned).length
  if (source.id !== 'demo')
    return (
      <>
        <div className="titleRow">
          <h1>{source.name}</h1>
          <div className="row gap-2 flex-wrap">
            {pinCount > 0 && pinCount < 3 && (
              <button className="btn primary" onClick={ctx.buildDashboard}>
                Complete dashboard
              </button>
            )}
            <button className="btn" onClick={() => ctx.go('Data sources')}>
              View schema
            </button>
          </div>
        </div>
        <Ask ctx={ctx} />
        <Pins ctx={ctx} />
        {pinCount === 0 && (
          <div className="card mt-6">
            <div className="empty">
              <span className="square">
                <ChartNoAxesCombined size={22} />
              </span>
              <h2>Build your dashboard</h2>
              <p>
                {Object.values(source.columns).includes('date')
                  ? 'Generate three views, including a monthly trend, or pin individual query results.'
                  : 'Generate three views using the available categories and totals. Dates are optional.'}
              </p>
              <button className="btn primary mt-2" onClick={ctx.buildDashboard}>
                <Stars size={15} />
                Generate dashboard
              </button>
            </div>
          </div>
        )}
        <h2 className="mt-8 mb-4">Explore this dataset</h2>
        <Suggestions ctx={ctx} />
      </>
    )
  if (!data) return <div className="loading">Calculating sales…</div>
  return (
    <>
      <div className="titleRow">
        <h1>Sales overview</h1>
        <div className="row gap-2.5">
          <Select
            title="Date range"
            icon={CalendarDays}
            value={data.days}
            onChange={ctx.setDays}
            items={[7, 30, 90].map((n) => ({ value: n, label: 'Last ' + n + ' days' }))}
          />
          <ExportMenu onChange={(format) => ctx.download(format, null, data)} />
        </div>
      </div>
      <Ask ctx={ctx} />
      <div className="metrics">
        {metrics.map((item) => (
          <Metric key={item[0]} item={item} data={data} />
        ))}
      </div>
      <Pins ctx={ctx} />
      <div className="panelGrid">
        <Trend data={data} />
        <Channels data={data} />
      </div>
      <div className="panelGrid bottomGrid">
        <Products ctx={ctx} data={data} />
        <section className="card insights">
          <h2 className="row gap-2">
            <span className="purple">
              <Stars size={19} />
            </span>
            Key insights
          </h2>
          {findings(data).map((line, i) => (
            <div className="finding" key={i}>
              <i />
              {line}
            </div>
          ))}
          <button
            className="link mt-4"
            onClick={() =>
              ctx.ask('Compare revenue by channel vs the previous ' + data.days + ' days')
            }
          >
            Explore sales changes <ArrowRight size={15} />
          </button>
        </section>
      </div>
      <p className="footnote">
        Sample store · {date(data.from, true)} – {date(data.anchor, true)} · USD · Changes compare
        the previous {data.days} days
      </p>
    </>
  )
}
export function Suggestions({ ctx }) {
  return (
    <div className="suggestions">
      {ctx.source.questions.map((q) => (
        <button key={q} onClick={() => ctx.ask(q)}>
          {q}
          <ArrowUpRight size={16} />
        </button>
      ))}
    </div>
  )
}
