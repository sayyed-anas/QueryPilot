import React, { useState } from 'react'
import {
  Pin,
  PinOff,
  Copy,
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  Trash2,
  RotateCw,
  History,
  ArrowRight,
  ChartColumn,
  Table2,
  CodeXml,
  Search,
} from 'lucide-react'
import { ResultChart } from './charts'
import { Ask, Stars, Select, IconButton, DataTable, Empty, fmt, date, ExportMenu } from './ui'
import { Suggestions } from './dashboard'
const nice = (s) => s?.replaceAll('_', ' ')
export function NewQuery({ ctx }) {
  return (
    <div className="startQuery">
      <div className="square">
        <Stars size={27} />
      </div>
      <h1>What would you like to know?</h1>
      <p className="muted">
        {ctx.source.name} · {ctx.info.mode === 'local' ? 'Local query mode' : ctx.info.mode + ' AI'}
      </p>
      <Ask ctx={ctx} focus />
      <h3>Try a question</h3>
      <Suggestions ctx={ctx} />
      <h3>Available columns</h3>
      <div className="tags">
        {Object.keys(ctx.source.columns).map((k) => (
          <span key={k}>{k}</span>
        ))}
      </div>
      <p className="muted mt-5">
        {ctx.info.mode === 'local'
          ? 'Local mode supports common totals, averages, counts, rankings, and time trends. Use the exact column names for uploaded data.'
          : 'Your AI provider receives the question, schema, relevant query examples and up to 25 result rows.'}
      </p>
    </div>
  )
}
export function QueryResult({ ctx }) {
  const r = ctx.active,
    { result } = r,
    p = result.plan
  const [tab, setTab] = useState('Chart'),
    [type, setType] = useState(p.bucket ? 'line' : 'bar')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.sql)
      ctx.notify('Copied SQL')
    } catch {
      ctx.notify('Select the SQL text to copy it.')
    }
  }
  return (
    <>
      <div className="titleRow">
        <h1>Query results</h1>
        <div className="row flex-wrap gap-2">
          <button
            className={'btn ' + (r.saved ? 'activeBtn' : '')}
            onClick={() => ctx.update(r.id, { saved: !r.saved })}
          >
            <Bookmark fill={r.saved ? 'currentColor' : 'none'} size={16} />
            {r.saved ? 'Saved' : 'Save'}
          </button>
          <button
            className={'btn ' + (r.pinned ? 'activeBtn' : '')}
            onClick={() => ctx.update(r.id, { pinned: !r.pinned })}
          >
            {r.pinned ? <PinOff size={16} /> : <Pin size={16} />}
            {r.pinned ? 'Unpin' : 'Pin'}
          </button>
          <ExportMenu onChange={(f) => ctx.download(f, r)} />
        </div>
      </div>
      <section className="card resultCard">
        <div className="row justify-between gap-3">
          <h2>{r.question}</h2>
          <IconButton title="Run again" onClick={() => ctx.rerun(r)}>
            <RotateCw size={16} />
          </IconButton>
        </div>
        <div className="runMeta">
          {result.model} · {result.elapsed} ms · {result.rows.length} rows ·{' '}
          {date(r.created_at, true)}
          {result.repaired ? ' · Plan corrected' : ''}
        </div>
        {result.warning && (
          <div className="notice" role="status">
            <p>{result.warning}</p>
            {result.engine !== 'local' &&
              !result.aiReport &&
              result.rows.length > 0 &&
              (ctx.info.mode === result.engine ? (
                <button
                  className="link mt-2"
                  disabled={ctx.busy}
                  onClick={() => ctx.retrySummary(r.id)}
                >
                  <RotateCw size={14} /> Retry summary
                </button>
              ) : (
                <p className="mt-2">
                  Enable {result.engine === 'groq' ? 'Groq' : 'Gemini'} on the server to retry this
                  summary.
                </p>
              ))}
          </div>
        )}
        <div className="tags mt-3">
          <span>
            {p.aggregate.toUpperCase()} {nice(p.metric) || 'rows'}
          </span>
          {p.group && (
            <span>
              By {nice(p.group)} {p.bucket && '· ' + p.bucket}
            </span>
          )}
          <span>{p.days ? 'Last ' + p.days + ' days' : 'All rows'}</span>
          {p.filters.map((f, i) => (
            <span key={i}>
              {f.column} {f.op} {f.value}
            </span>
          ))}
          {p.comparison && <span>vs previous period</span>}
        </div>
        <div className="tabs">
          {[
            ['Chart', ChartColumn],
            ['Table', Table2],
            ['SQL', CodeXml],
          ].map(([name, I]) => (
            <button
              key={name}
              onClick={() => setTab(name)}
              className={tab === name ? 'chosen' : ''}
            >
              <I size={16} />
              {name}
            </button>
          ))}
          {tab === 'Chart' && p.group && (
            <Select
              className="small ml-auto"
              title="Chart type"
              items={[
                { value: 'line', label: 'Line' },
                { value: 'bar', label: 'Bar' },
              ]}
              value={type}
              onChange={setType}
            />
          )}
        </div>
        {tab === 'Chart' ? (
          <ResultChart result={result} type={type} />
        ) : tab === 'Table' ? (
          <DataTable
            rows={result.rows}
            headers={{
              label: nice(p.group) || 'Scope',
              value: p.aggregate + ' ' + (p.metric || 'rows'),
              previous: 'Previous',
            }}
          />
        ) : (
          <div>
            <div className="row justify-between">
              <small>PostgreSQL · Read only</small>
              <button className="link" onClick={copy}>
                <Copy size={15} />
                Copy SQL
              </button>
            </div>
            <pre>{result.sql}</pre>
            <p className="muted">Parameters in order</p>
            <pre>{JSON.stringify(result.params)}</pre>
          </div>
        )}
        <div className="explanation">
          <div className="row gap-2 mb-2 purple">
            <Stars size={17} />
            <b>Calculated insight</b>
          </div>
          {result.insight}
          {result.aiReport && (
            <>
              <h3>
                AI interpretation
                {result.aiReport.model && result.aiReport.model !== result.model
                  ? ' · ' + result.aiReport.model
                  : ''}
              </h3>
              <p>{result.aiReport.summary}</p>
              {result.aiReport.followUp && (
                <button
                  className="link mt-3"
                  onClick={() => ctx.ask(result.aiReport.followUp, r.id)}
                >
                  {result.aiReport.followUp} <ArrowRight size={16} />
                </button>
              )}
            </>
          )}
        </div>
        <div className="row justify-between mt-3 gap-3">
          <div className="muted text-xs">
            {result.engine !== 'local'
              ? fmt(result.usage.input + result.usage.output) +
                ' chat tokens · ' +
                result.retrieved +
                ' examples retrieved'
              : 'Local analysis · No API key used'}
          </div>
          <div className="row gap-1">
            {[
              [1, ThumbsUp],
              [-1, ThumbsDown],
            ].map(([n, I]) => (
              <IconButton
                key={n}
                className={r.rating === n ? 'activeBtn' : ''}
                title={n === 1 ? 'Helpful' : 'Unhelpful'}
                onClick={() => ctx.update(r.id, { rating: r.rating === n ? null : n })}
              >
                <I size={16} />
              </IconButton>
            ))}
          </div>
        </div>
      </section>
      <Ask ctx={ctx} follow />
    </>
  )
}
export function RunList({ ctx }) {
  const [search, setSearch] = useState('')
  const saved = ctx.page === 'Saved queries'
  const rows = ctx.runs.filter(
    (r) => (!saved || r.saved) && r.question.toLowerCase().includes(search.toLowerCase())
  )
  return (
    <>
      <div className="titleRow">
        <h1>{ctx.page}</h1>
        <label className="search">
          <Search size={16} />
          <input
            placeholder="Search queries"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <section className="card">
        {!rows.length ? (
          <Empty
            icon={saved ? Bookmark : History}
            title={search ? 'No matches' : saved ? 'No saved queries yet' : 'No queries yet'}
          >
            {search
              ? 'Try another search.'
              : saved
                ? 'Use Save on a result to keep it here.'
                : 'Ask a question to start exploring.'}
          </Empty>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="runRow">
              <button className="grow min-w-0 text-left" onClick={() => ctx.open(r)}>
                <b>{r.question}</b>
                <div className="muted text-xs mt-1.5">
                  {date(r.created_at, true)} · {r.result.rows.length} rows · {r.result.model}
                </div>
              </button>
              <IconButton
                title={r.saved ? 'Remove bookmark' : 'Save query'}
                onClick={() => ctx.update(r.id, { saved: !r.saved })}
              >
                <Bookmark size={17} fill={r.saved ? 'currentColor' : 'none'} />
              </IconButton>
              <IconButton
                title="Delete query"
                onClick={() =>
                  ctx.confirm('Delete this query and its pinned chart?', () => ctx.removeRun(r.id))
                }
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
          ))
        )}
      </section>
    </>
  )
}
