import React, { useState, useId } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Tooltip,
  CartesianGrid,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from 'recharts'
import { colors, compact, fmt, money, date, Select } from './ui'
const ticks = { fill: '#828698', fontSize: 11, fontWeight: 450 }
export function Sparkline({ data, color }) {
  const id = useId().replaceAll(':', '')
  return (
    <div className="spark" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data.map((v) => ({ v }))}
          margin={{ left: 0, top: 3, right: 1, bottom: 1 }}
        >
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity=".24" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Area
            dataKey="v"
            type="monotone"
            stroke={color}
            isAnimationActive={false}
            strokeWidth={1.9}
            fill={'url(#' + id + ')'}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
function ChartTip({ active, payload, label, currency }) {
  if (!active || !payload?.length) return null
  return (
    <div className="chartTip">
      {label && <strong>{label}</strong>}
      {payload.map((entry, i) => (
        <div key={i} className="row gap-2">
          <i className="dot" style={{ background: entry.color || entry.payload.fill }} />
          {entry.name}
          <b>{(currency ? money : fmt)(entry.value, 2)}</b>
        </div>
      ))}
    </div>
  )
}
export function Trend({ data }) {
  const [grain, setGrain] = useState('day')
  const rows = []
  for (const [i, d] of data.trend.entries()) {
    if (grain === 'day' || i % 7 === 0) rows.push({ label: date(d.date), current: 0, previous: 0 })
    const r = rows.at(-1)
    r.current += d.revenue
    r.previous += d.previous.revenue
  }
  return (
    <section className="card chartCard">
      <div className="row justify-between">
        <h2>Revenue trend</h2>
        <Select
          title="Chart interval"
          className="small"
          value={grain}
          onChange={setGrain}
          items={[
            { value: 'day', label: 'Daily' },
            { value: 'week', label: 'Weekly' },
          ]}
        />
      </div>
      <div className="legend row gap-5">
        <span>
          <i className="lineKey" />
          Current period
        </span>
        <span>
          <i className="lineKey dashed" />
          Previous period
        </span>
      </div>
      <div className="mainPlot">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 9, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="revenueFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#7956fc" stopOpacity=".23" />
                <stop offset="100%" stopColor="#7956fc" stopOpacity="0.015" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 4" stroke="#e6e6ef" vertical={false} />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={ticks}
              minTickGap={25}
              interval="preserveStartEnd"
              tickMargin={13}
              height={35}
            />
            <YAxis
              tick={ticks}
              axisLine={false}
              tickLine={false}
              tickFormatter={(n) => '$' + compact(n)}
              tickMargin={9}
              width={48}
              tickCount={6}
            />
            <Tooltip
              cursor={{ stroke: '#b2a1fa', strokeDasharray: '4 4' }}
              content={<ChartTip currency />}
            />
            <Area
              type="monotone"
              dataKey="previous"
              name="Previous"
              stroke="#bdc3d4"
              strokeWidth={2}
              strokeDasharray="5 5"
              fill="none"
              isAnimationActive={false}
              dot={false}
            />
            <Area
              type="monotone"
              dataKey="current"
              name="Revenue"
              stroke={colors[0]}
              strokeWidth={2.8}
              fill="url(#revenueFill)"
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
export function Channels({ data }) {
  const [hover, setHover] = useState(null)
  const chosen = data.channels[hover]
  return (
    <section className="card chartCard channels">
      <h2>Sales by channel</h2>
      <div className="donutPlot">
        <div className="centerText">
          <small>{chosen?.name || 'Total sales'}</small>
          <strong>${compact(chosen?.value ?? data.now.revenue)}</strong>
        </div>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.channels}
              dataKey="value"
              innerRadius="69%"
              outerRadius="95%"
              strokeWidth={0}
              paddingAngle={2.2}
              startAngle={90}
              endAngle={-270}
              cornerRadius={4}
              isAnimationActive={false}
              onMouseEnter={(_, i) => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {data.channels.map((c, i) => (
                <Cell
                  key={c.name}
                  fill={colors[i]}
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="channelList">
        {data.channels.map((c, i) => (
          <div key={c.name} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <i className="dot" style={{ background: colors[i] }} />
            {c.name}
            <b>{((100 * c.value) / data.now.revenue).toFixed(1)}%</b>
          </div>
        ))}
      </div>
    </section>
  )
}
export function ResultChart({ result, type, mini }) {
  const { rows, plan } = result
  if (!rows.length) return <div className="empty">No values to plot</div>
  if (!plan.group && !plan.comparison) return <div className="single">{fmt(rows[0].value, 2)}</div>
  const line = type === 'line',
    Plot = line ? AreaChart : BarChart
  return (
    <div style={{ height: mini ? 185 : 305 }}>
      <ResponsiveContainer width="100%" height="100%">
        <Plot data={rows} margin={{ top: 14, right: 10, left: 0, bottom: 12 }}>
          <CartesianGrid strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="label"
            tick={ticks}
            axisLine={false}
            tickLine={false}
            tickFormatter={(s) => (s.length > 17 ? s.slice(0, 15) + '…' : s)}
            tickMargin={9}
          />
          <YAxis tick={ticks} tickFormatter={compact} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTip />} cursor={{ fill: '#f2f0ff' }} />
          {plan.comparison &&
            (line ? (
              <Area
                isAnimationActive={false}
                type="monotone"
                dataKey="previous"
                name="Previous"
                stroke={colors[1]}
                fill={colors[1]}
                fillOpacity={0.09}
              />
            ) : (
              <Bar
                isAnimationActive={false}
                dataKey="previous"
                name="Previous"
                fill={colors[1]}
                radius={[5, 5, 0, 0]}
                maxBarSize={55}
              />
            ))}
          {line ? (
            <Area
              isAnimationActive={false}
              dataKey="value"
              name="Value"
              stroke={colors[0]}
              strokeWidth={2.4}
              type="monotone"
              fill={colors[0]}
              fillOpacity={0.13}
            />
          ) : (
            <Bar
              isAnimationActive={false}
              dataKey="value"
              name="Value"
              fill={colors[0]}
              radius={[6, 6, 0, 0]}
              maxBarSize={66}
            />
          )}
        </Plot>
      </ResponsiveContainer>
    </div>
  )
}
