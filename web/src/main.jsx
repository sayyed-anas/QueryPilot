import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/manrope/index.css'
import './style.css'
import {
  Plus,
  LayoutDashboard,
  Database,
  Bookmark,
  History,
  Settings,
  PanelLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Upload,
  MessageSquare,
  LoaderCircle,
  X,
} from 'lucide-react'
import { api, IconButton, SourcePicker, cn } from './ui'
import { Overview, findings } from './dashboard'
import { RunList, NewQuery, QueryResult } from './queries'
import { WorkspaceModal, Sources } from './workspace'
const nav = [
  ['Overview', LayoutDashboard],
  ['Data sources', Database],
  ['Saved queries', Bookmark],
  ['History', History],
]
function Sidebar({ ctx }) {
  const { user } = ctx.info,
    recent = ctx.runs.slice(0, 5)
  const suggests =
    ctx.source.id === 'demo'
      ? [
          'Revenue by region',
          'Top 5 products by sales',
          'Monthly order trends',
          'Profit by category',
        ]
      : ctx.source.questions.slice(0, 4)
  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => ctx.go('Overview')}>
        <img width="34" height="34" src="/logo.svg" alt="" />
        QueryPilot
      </button>
      <button className="newQuery" onClick={() => ctx.go('New query')}>
        <Plus size={18} /> New query <kbd>{/Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      <nav>
        {nav.map(([t, I]) => (
          <button
            key={t}
            onClick={() => ctx.go(t)}
            className={cn('navItem', ctx.page === t && 'current')}
          >
            <I size={18} />
            {t}
          </button>
        ))}
      </nav>
      <div className="recents">
        <h4>{recent.length ? 'Recent queries' : 'Suggested queries'}</h4>
        {recent.length
          ? recent.map((r) => (
              <button
                key={r.id}
                className={cn(
                  'navItem',
                  r.id === ctx.active?.id && ctx.page === 'Query results' && 'current'
                )}
                title={r.question}
                onClick={() => ctx.open(r)}
              >
                <MessageSquare size={15} />
                <span className="truncate">{r.question}</span>
              </button>
            ))
          : suggests.map((q) => (
              <button className="navItem" title={q} key={q} onClick={() => ctx.ask(q)}>
                <MessageSquare size={15} />
                <span className="truncate">{q}</span>
              </button>
            ))}
      </div>
      <div className="sidebarFoot">
        <button className="navItem" onClick={() => ctx.setModal('Settings')}>
          <Settings size={18} />
          Settings
        </button>
        <button className="profile" onClick={() => ctx.setModal('Settings')}>
          <span className="avatar">
            {user.name
              .split(' ')
              .map((s) => s[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()}
          </span>
          <span className="min-w-0 text-left">
            <b className="block truncate">{user.name}</b>
            <small>{user.email ? 'Personal workspace' : 'Guest workspace'}</small>
          </span>
          <ChevronsUpDown size={15} className="ml-auto" />
        </button>
      </div>
    </aside>
  )
}
function App() {
  const [info, setInfo] = useState(),
    [sid, setSid] = useState('demo'),
    [data, setData] = useState(),
    [days, setDays] = useState(30)
  const [page, setPage] = useState('Overview'),
    [modal, setModal] = useState(''),
    [runs, setRuns] = useState([]),
    [activeId, setActive] = useState()
  const [busy, setBusy] = useState(false),
    [step, setStep] = useState(''),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [confirmation, setConfirm] = useState()
  const [compact, setCompact] = useState(false),
    [drawer, setDrawer] = useState(false),
    timer = useRef(),
    revision = useRef(0)
  const source = info?.sources.find((s) => s.id === sid) || info?.sources[0]
  const active = runs.find((r) => r.id === activeId)
  const refresh = async () => setInfo(await api('bootstrap'))
  const loadHistory = async (id) => {
    const seq = ++revision.current
    const response = await api('runs?source=' + encodeURIComponent(id))
    if (seq === revision.current) setRuns(response)
  }
  function go(p) {
    setPage(p)
    setError('')
    setDrawer(false)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message))
  }, [])
  useEffect(() => {
    if (!source) return
    loadHistory(source.id).catch((e) => setError(e.message))
  }, [source?.id])
  useEffect(() => {
    let live = true
    if (source?.id === 'demo')
      api('overview?days=' + days)
        .then((v) => live && setData(v))
        .catch((e) => setError(e.message))
    return () => {
      live = false
    }
  }, [days, source?.id])
  useEffect(() => {
    function press(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !modal && !busy) {
        e.preventDefault()
        go('New query')
        document.querySelector('.ask input')?.focus()
      }
      if (e.key === 'Escape') setDrawer(false)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [modal, busy])
  const notify = (t) => {
    clearTimeout(timer.current)
    setToast(t)
    timer.current = setTimeout(() => setToast(''), 3000)
  }
  const switchSource = (id, next = 'Overview') => {
    if (id !== sid) {
      setRuns([])
      setSid(id)
      setActive(null)
    }
    go(next)
  }
  const open = (r) => {
    setActive(r.id)
    go('Query results')
  }
  async function ask(question, parent, replay = false) {
    if (busy) return
    setDrawer(false)
    setBusy(true)
    setError('')
    try {
      const r = await api('ask', { source: sid, question, parent, replay })
      revision.current++
      setRuns((old) => [r, ...old])
      open(r)
      refresh().catch(() => {})
    } catch (e) {
      setError(e.message)
      window.scrollTo(0, 0)
    } finally {
      setBusy(false)
    }
  }
  async function buildDashboard() {
    if (busy) return
    const pinned = runs.filter((r) => r.pinned)
    const needed = 3 - pinned.length
    const questions = source.questions.filter((q) => !pinned.some((r) => r.question === q))
    if (needed <= 0 || !questions.length) return
    setBusy(true)
    setError('')
    let built = 0
    let failure
    try {
      for (const question of questions) {
        setStep('Building view ' + (pinned.length + built + 1) + ' of 3…')
        try {
          const run = await api('ask', { question, source: sid, dashboard: true })
          revision.current++
          setRuns((old) => [run, ...old])
          if (++built === needed) break
        } catch (e) {
          failure = e
          // A bad suggestion should not block an unrelated chart. Stop on
          // network, authentication, rate-limit and service errors.
          if (![400, 422].includes(e.status)) break
        }
      }
      if (built === needed) notify('Dashboard created')
      else
        setError(
          'Added ' +
            built +
            ' of ' +
            needed +
            ' views. ' +
            (failure?.message || 'Try another question.')
        )
    } finally {
      setBusy(false)
      setStep('')
      refresh().catch(() => {})
    }
  }
  async function retrySummary(id) {
    if (busy) return
    setError('')
    setStep('Retrying AI summary…')
    setBusy(true)
    try {
      const { result } = await api('runs/' + id + '/summary', {})
      setRuns((old) => old.map((r) => (r.id === id ? { ...r, result } : r)))
      if (result.aiReport) notify('AI interpretation added')
      refresh().catch(() => {})
    } catch (e) {
      setError(e.message)
    } finally {
      setStep('')
      setBusy(false)
    }
  }
  async function update(id, changes) {
    try {
      const values = await api('runs/' + id, changes, 'PATCH')
      setRuns((old) => old.map((r) => (r.id === id ? { ...r, ...values } : r)))
      if ('rating' in changes) await refresh()
      if (changes.pinned) notify('Pinned to Overview')
      if (changes.saved) notify('Added to Saved queries')
    } catch (e) {
      setError(e.message)
    }
  }
  const removeRun = async (id) => {
    try {
      await api('runs/' + id, {}, 'DELETE')
      setRuns((old) => old.filter((r) => r.id !== id))
      await refresh()
    } catch (e) {
      setError(e.message)
    }
  }
  const removeSource = async () => {
    try {
      await api('sources/' + sid, {}, 'DELETE')
      switchSource('demo', 'Data sources')
      await refresh()
    } catch (e) {
      setError(e.message)
    }
  }
  const confirm = (text, action) => {
    setConfirm({ text, action })
    setModal('Confirm deletion')
  }
  const download = async (format, run, stats) => {
    try {
      const { exportFile } = await import('./export.js')
      await exportFile(format, run, stats, stats ? findings(stats) : [], source.name)
      notify('Export ready')
    } catch {
      setError('Unable to export this report. Try CSV instead.')
    }
  }
  if (!info)
    return (
      <div className="splash">
        <img src="/logo.svg" width="46" alt="" />
        {error || 'Opening QueryPilot…'}
        {error && (
          <button className="btn" onClick={() => location.reload()}>
            Retry
          </button>
        )}
      </div>
    )
  const ctx = {
    info,
    refresh,
    buildDashboard,
    source,
    switchSource,
    ask,
    open,
    update,
    removeRun,
    removeSource,
    active,
    page,
    go,
    runs,
    busy,
    notify,
    modal,
    setModal,
    confirmation,
    confirm,
    data,
    setDays,
    download,
    retrySummary,
    rerun: (r) => ask(r.question, r.id, true),
  }
  return (
    <div className={cn('shell', compact && 'collapsed', drawer && 'drawer')}>
      {drawer && (
        <button className="scrim" aria-label="Close navigation" onClick={() => setDrawer(false)} />
      )}
      <Sidebar ctx={ctx} />
      <main>
        <header>
          <div className="row gap-3">
            <IconButton
              className="sideToggle"
              title="Toggle navigation"
              onClick={() =>
                window.innerWidth <= 840 ? setDrawer((v) => !v) : setCompact((v) => !v)
              }
            >
              <PanelLeft size={18} />
            </IconButton>
            <div className="crumb">
              <span>Workspace</span>
              <ChevronRight size={14} />
              <b>{page}</b>
            </div>
          </div>
          <div className="row gap-3 headActions">
            <SourcePicker ctx={ctx} />
            <button
              aria-label="Import data"
              className="btn import"
              onClick={() => setModal('Import data')}
            >
              <Upload size={15} />
              <span>Import data</span>
            </button>
            <IconButton title="Help" onClick={() => setModal('Using QueryPilot')}>
              <CircleHelp size={19} />
            </IconButton>
          </div>
        </header>
        <div className="content">
          {info.mode !== 'local' && ['Overview', 'New query', 'Query results'].includes(page) && (
            <p className="muted mb-4">
              AI enabled · {info.mode} receives the schema, question, relevant prior queries and up
              to 25 result rows.
            </p>
          )}
          {error && (
            <div className="notice row justify-between mb-5" role="alert">
              {error}
              <IconButton title="Dismiss" onClick={() => setError('')}>
                <X size={16} />
              </IconButton>
            </div>
          )}
          {page === 'Overview' ? (
            <Overview ctx={ctx} />
          ) : page === 'Data sources' ? (
            <Sources ctx={ctx} />
          ) : page === 'New query' ? (
            <NewQuery ctx={ctx} />
          ) : page === 'Query results' && active ? (
            <QueryResult key={active.id} ctx={ctx} />
          ) : (
            <RunList ctx={ctx} />
          )}
        </div>
      </main>
      {modal && <WorkspaceModal ctx={ctx} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {busy && (
        <div className="working" role="status">
          <span>
            <LoaderCircle className="spin" size={21} />
            {step || 'Analyzing ' + source.name + '…'}
          </span>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
