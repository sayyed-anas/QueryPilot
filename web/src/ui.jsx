import React, { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Menu from '@radix-ui/react-dropdown-menu'
import {
  ChevronDown,
  Check,
  X,
  ArrowUp,
  LoaderCircle,
  Sparkles,
  Database,
  FileSpreadsheet,
  FileText,
} from 'lucide-react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
export const cn = (...args) => twMerge(clsx(...args))
export const fmt = (n, d = 0) =>
  n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d })
export const money = (n, d = 0) => (n == null ? '—' : '$' + fmt(n, d))
export const compact = (n) =>
  Math.abs(n) >= 1000000
    ? fmt(n / 1000000, 1) + 'M'
    : Math.abs(n) >= 1000
      ? fmt(n / 1000, 1) + 'k'
      : fmt(n, 2)
export const date = (s, full = false) =>
  new Date(s).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(full ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
export const colors = ['#7352F6', '#38C5AF', '#FFB75E', '#6598FF', '#F1859D', '#99A6C3']
export async function api(path, body, method) {
  const r = await fetch('/api/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json', 'X-QueryPilot': '1' },
          body: JSON.stringify(body),
        }
      : {}),
  })
  if (r.status === 413)
    throw new Error('The upload is too large after conversion. Try fewer rows or columns.')
  const result = await r.json().catch(() => {
    throw new Error(
      'The API did not return JSON (HTTP ' + r.status + '). Check /health and the deployment logs.'
    )
  })
  if (!r.ok) throw Object.assign(new Error(result.error || 'Request failed.'), { status: r.status })
  return result
}
export function IconButton({ title, children, className, ...rest }) {
  return (
    <button title={title} aria-label={title} className={cn('iconBtn', className)} {...rest}>
      {children}
    </button>
  )
}
export function Select({
  title,
  icon: Icon,
  items,
  value,
  onChange,
  children,
  className,
  align = 'end',
}) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <button className={cn('btn', className)} aria-label={title}>
          {Icon && <Icon size={16} />} {children || items.find((i) => i.value === value)?.label}{' '}
          <ChevronDown size={15} />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="popup" sideOffset={7} align={align}>
          {items.map(({ value: v, label, icon: I }) => (
            <Menu.Item key={v} className="option" onSelect={() => onChange(v)}>
              {I && <I size={16} />}
              <span>{label}</span>
              {value === v && <Check size={15} />}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
export function Modal({ title, close, children, wide = false }) {
  return (
    <Dialog.Root open onOpenChange={(v) => !v && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className={cn('modal', wide && 'wide')} aria-describedby={undefined}>
          <div className="row justify-between mb-5">
            <Dialog.Title className="heading">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton title="Close">
                <X size={19} />
              </IconButton>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Stars({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true" fill="currentColor">
      <path d="M10 4.2c.3-.9 1.5-.9 1.8 0l1.5 5.4a4.3 4.3 0 0 0 3 3l5.3 1.5a.93.93 0 0 1 0 1.8l-5.3 1.5a4.3 4.3 0 0 0-3 3l-1.5 5c-.3.9-1.5.9-1.8 0l-1.5-5a4.3 4.3 0 0 0-3-3L.7 15.9a.93.93 0 0 1 0-1.8l4.8-1.5a4.3 4.3 0 0 0 3-3zM20.4.5c.2-.6 1-.6 1.2 0L22.4 3c.2.7.6 1.1 1.3 1.3l2 .6c.5.2.5 1 0 1.2l-2 .6c-.7.2-1.1.6-1.3 1.3l-.8 2.5c-.2.6-1 .6-1.2 0L19.6 8c-.2-.7-.6-1.1-1.3-1.3l-2-.6c-.6-.2-.6-1 0-1.2l2-.6c.7-.2 1.1-.6 1.3-1.3z" />
    </svg>
  )
}
export function Ask({ ctx, follow = false, focus = false }) {
  const [text, setText] = useState('')
  return (
    <form
      className="ask"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim().length > 1 && !ctx.busy)
          ctx.ask(text.trim(), follow ? ctx.active?.id : null)
      }}
    >
      <Stars size={23} />
      <input
        autoFocus={focus}
        aria-label="Ask about your data"
        type="text"
        placeholder={follow ? 'Ask a follow-up question…' : 'Ask anything about your data…'}
        maxLength={600}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button
        type="submit"
        className="send"
        title="Run query"
        aria-label="Run query"
        disabled={ctx.busy}
        onClick={(e) => {
          if (text.trim().length < 2) {
            e.preventDefault()
            if (ctx.page !== 'New query') ctx.go('New query')
            else e.currentTarget.previousSibling.focus()
          }
        }}
      >
        {ctx.busy ? (
          <LoaderCircle className="spin" size={18} />
        ) : (
          <ArrowUp size={20} strokeWidth={2.25} />
        )}
      </button>
    </form>
  )
}
export function Empty({ icon: Icon = Sparkles, title, children }) {
  return (
    <div className="empty">
      <span className="square">
        <Icon size={22} />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}
export function DataTable({ rows, headers }) {
  if (!rows.length) return <p className="muted py-6">No matching records.</p>
  const keys = Object.keys(rows[0])
  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{headers?.[k] || k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k}>{r[k] == null ? '—' : String(r[k])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function ExportMenu({ onChange }) {
  return (
    <Select
      title="Export"
      icon={FileText}
      onChange={onChange}
      items={[
        { value: 'pdf', label: 'PDF report', icon: FileText },
        { value: 'csv', label: 'CSV data', icon: FileSpreadsheet },
      ]}
    >
      Export
    </Select>
  )
}
export function SourcePicker({ ctx }) {
  return (
    <Select
      className="sourceBtn"
      title="Switch data source"
      icon={Database}
      value={ctx.source.id}
      onChange={ctx.switchSource}
      items={ctx.info.sources.map((s) => ({
        value: s.id,
        label: s.name,
        icon: s.kind === 'Upload' ? FileSpreadsheet : Database,
      }))}
    >
      <span className="truncate">{ctx.source.name}</span>
      <i className="live" />
    </Select>
  )
}
