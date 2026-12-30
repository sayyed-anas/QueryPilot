import React, { useState, useEffect } from 'react'
import {
  Upload,
  Database,
  Trash2,
  FileSpreadsheet,
  Check,
  ArrowRight,
  UserRound,
  LogOut,
} from 'lucide-react'
import { api, Modal, DataTable, IconButton, fmt, cn } from './ui'
function SourceTable({ ctx }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    api('sources/' + encodeURIComponent(ctx.source.id))
      .then((r) => live && setRows(r))
      .catch((e) => live && setErr(e.message))
    return () => {
      live = false
    }
  }, [ctx.source.id])
  return err ? (
    <div className="notice">{err}</div>
  ) : rows ? (
    <DataTable rows={rows} />
  ) : (
    <p className="muted">Reading preview…</p>
  )
}
export function Sources({ ctx }) {
  const s = ctx.source
  return (
    <>
      <div className="titleRow">
        <div>
          <h1>Data sources</h1>
          <p className="muted mt-2">Explore the sample store or import a CSV or Excel file.</p>
        </div>
        <button className="btn primary" onClick={() => ctx.setModal('Import data')}>
          <Upload size={16} />
          Import data
        </button>
      </div>
      <div className="sourceGrid">
        {ctx.info.sources.map((d) => {
          const I = d.kind === 'Upload' ? FileSpreadsheet : Database
          return (
            <button
              key={d.id}
              className={cn('card dataset', s.id === d.id && 'selected')}
              onClick={() => ctx.switchSource(d.id, 'Data sources')}
            >
              <I size={19} />
              <div className="min-w-0">
                <b className="truncate block">{d.name}</b>
                <div className="muted text-xs mt-1">
                  {d.kind} · {Object.keys(d.columns).length} columns
                </div>
              </div>
              {s.id === d.id && <Check size={17} className="ml-auto" />}
            </button>
          )
        })}
      </div>
      <section className="card p-6 mt-6">
        <div className="row justify-between flex-wrap gap-4">
          <h2>{s.name}</h2>
          <div className="row gap-3">
            {s.kind === 'Upload' && (
              <IconButton
                title="Remove dataset"
                onClick={() =>
                  ctx.confirm('Remove ' + s.name + ' and all its query results?', ctx.removeSource)
                }
              >
                <Trash2 size={16} />
              </IconButton>
            )}
            {s.id !== 'demo' && (
              <button className="btn" onClick={() => ctx.go('Overview')}>
                Dashboard
              </button>
            )}
            <button className="btn" onClick={() => ctx.go('New query')}>
              Query this data <ArrowRight size={15} />
            </button>
          </div>
        </div>
        <p className="muted mt-2">
          {s.size ? fmt(s.size) + ' rows · ' : ''}
          {s.kind} {s.start && ' · ' + s.start + ' to ' + s.end_date}
        </p>
        <h3>Schema</h3>
        <div className="tags">
          {Object.entries(s.columns).map(([k, v]) => (
            <span key={k}>
              <b>{k}</b> {v}
            </span>
          ))}
        </div>
        <h3>Preview · First 8 rows</h3>
        <SourceTable key={s.id} ctx={ctx} />
      </section>
    </>
  )
}
async function parseFile(file) {
  if (file.size > 4 * 1024 * 1024) throw Error('Choose a file under 4 MB.')
  let matrix
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser')
    matrix = await readSheet(file, 1, { worker: false })
  } else if (/\.csv$/i.test(file.name)) {
    const { default: Papa } = await import('papaparse')
    const result = Papa.parse(await file.text(), { skipEmptyLines: 'greedy' })
    if (result.errors.some((e) => e.type === 'Quotes'))
      throw Error('Check quotation marks in the CSV.')
    matrix = result.data
  } else throw Error('Select a CSV or XLSX file.')
  const [head, ...rows] = matrix
  if (!head || !rows.length || rows.length > 5000 || head.length > 40)
    throw Error('Use a header row, 1–5,000 data rows and up to 40 columns.')
  return {
    name: file.name.replace(/\.[^.]+$/, '').slice(0, 80),
    headers: head.map((v, i) => String(v ?? 'column_' + (i + 1))),
    rows: rows.map((r) => r.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v))),
  }
}
function Import({ ctx }) {
  const [data, set] = useState(null),
    [err, error] = useState(''),
    [busy, wait] = useState(false)
  async function choose(e) {
    const file = e.target.files[0]
    if (!file) return
    error('')
    wait(true)
    set(null)
    try {
      set(await parseFile(file))
    } catch (e) {
      error(e.message)
    } finally {
      wait(false)
    }
  }
  async function send() {
    wait(true)
    try {
      const { id } = await api('import', data)
      await ctx.refresh()
      ctx.switchSource(id, 'Data sources')
      ctx.setModal('')
      ctx.notify('Dataset imported')
    } catch (e) {
      error(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <label className="drop">
        <Upload size={22} />
        <b>{data ? 'Choose another file' : 'Choose CSV or Excel file'}</b>
        <span>CSV or XLSX · Up to 4 MB</span>
        <input type="file" accept=".csv,.xlsx" disabled={busy} onChange={choose} />
      </label>
      <p className="muted my-4">
        The first row should contain unique headers. Imports use the first sheet and support up to
        5,000 rows and 40 columns. Dates are optional. Use YYYY-MM-DD for time trends.
      </p>
      {data && (
        <div>
          <h2>{data.name}</h2>
          <p className="muted">
            {fmt(data.rows.length)} rows · {data.headers.length} columns
          </p>
          <div className="tags mt-3">
            {data.headers.map((c, i) => (
              <span key={i}>{c}</span>
            ))}
          </div>
        </div>
      )}
      {err && <p className="notice">{err}</p>}
      <button className="btn primary w-full mt-5" onClick={send} disabled={!data || busy}>
        {busy ? 'Working…' : 'Import dataset'}
      </button>
    </>
  )
}
function Auth({ ctx, register }) {
  const [err, error] = useState(''),
    [pending, setPending] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setPending(true)
    try {
      await api(
        'auth/' + (register ? 'register' : 'login'),
        Object.fromEntries(new FormData(e.currentTarget))
      )
      location.reload()
    } catch (e) {
      error(e.message)
      setPending(false)
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <p className="muted">
        {register
          ? 'Keep your current guest workspace and sign in from other devices.'
          : 'Signing in replaces this browser’s guest session. Create an account first to keep any guest data.'}
      </p>
      {register && (
        <label>
          Name
          <input type="text" name="name" required maxLength={60} />
        </label>
      )}
      <label>
        Email
        <input type="email" autoComplete="email" name="email" required />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          required
          minLength={10}
          maxLength={128}
          autoComplete={register ? 'new-password' : 'current-password'}
          placeholder="At least 10 characters"
        />
      </label>
      {err && <p className="notice">{err}</p>}
      <button className="btn primary" disabled={pending}>
        {register ? 'Create account' : 'Sign in'}
      </button>
      <button
        className="link justify-center"
        type="button"
        onClick={() => ctx.setModal(register ? 'Sign in' : 'Create account')}
      >
        {register ? 'Already registered? Sign in' : 'Create an account'}
      </button>
    </form>
  )
}
function SettingsPanel({ ctx }) {
  const { user, storage, mode, stats } = ctx.info
  return (
    <div className="stack">
      <div className="row gap-3">
        <span className="avatar">
          <UserRound size={19} />
        </span>
        <div>
          <b>{user.name}</b>
          <p className="muted">{user.email || 'Private guest workspace'}</p>
        </div>
      </div>
      {user.email ? (
        <button
          className="btn"
          onClick={async () => {
            await api('auth/logout', {})
            location.reload()
          }}
        >
          <LogOut size={15} /> Sign out
        </button>
      ) : (
        <div className="row gap-3">
          <button className="btn primary grow" onClick={() => ctx.setModal('Create account')}>
            Create account
          </button>
          <button className="btn grow" onClick={() => ctx.setModal('Sign in')}>
            Sign in
          </button>
        </div>
      )}
      <div className="settings">
        {Object.entries({
          Storage: storage,
          'Query engine': mode === 'local' ? 'Local rules' : mode,
          Queries: fmt(stats.queries),
          'Input / output tokens': fmt(stats.input) + ' / ' + fmt(stats.output),
          'Est. chat cost':
            stats.cost == null ? 'Rates not set' : '$' + Number(stats.cost).toFixed(5),
          'Helpful ratings': stats.positive + ' of ' + stats.rated,
        }).map(([key, value]) => (
          <div key={key}>
            <span>{key}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <p className="muted">
        {mode === 'local'
          ? 'Set AI_PROVIDER and a Groq or Gemini key in the server .env file, then restart to enable AI. Local analysis uses no cloud model.'
          : 'The configured AI provider receives the schema, question, relevant prior queries and up to 25 aggregated rows. Costs exclude embeddings and failed queries.'}
      </p>
    </div>
  )
}
export function WorkspaceModal({ ctx }) {
  const title = ctx.modal
  return (
    <Modal title={title} close={() => ctx.setModal('')}>
      {title === 'Import data' ? (
        <Import ctx={ctx} />
      ) : title === 'Create account' || title === 'Sign in' ? (
        <Auth key={title} ctx={ctx} register={title === 'Create account'} />
      ) : title === 'Settings' ? (
        <SettingsPanel ctx={ctx} />
      ) : title === 'Confirm deletion' ? (
        <>
          <p>{ctx.confirmation.text}</p>
          <div className="row justify-end gap-3 mt-6">
            <button className="btn" onClick={() => ctx.setModal('')}>
              Cancel
            </button>
            <button
              className="btn danger"
              onClick={() => {
                ctx.setModal('')
                ctx.confirmation.action()
              }}
            >
              Delete
            </button>
          </div>
        </>
      ) : (
        <div className="guide">
          <p>
            Northstar Store is a fictional retailer with a year of sample orders. Prices are in US
            dollars.
          </p>
          <ol>
            <li>
              Ask a question or start with a suggestion. The dashboard date filter controls the
              overview. Include a date range in your question to scope a query.
            </li>
            <li>Open SQL to see exactly what ran. Check the table before using a result.</li>
            <li>
              Save the query or pin a chart to the current dashboard. Follow-ups reuse the previous
              plan.
            </li>
            <li>Import a CSV or XLSX file from Data sources to try your own data.</li>
          </ol>
          <p>
            Use Ctrl or ⌘ + K for a new query. Guest sessions expire after 30 days. Create an
            account to retain access.
          </p>
        </div>
      )}
    </Modal>
  )
}
