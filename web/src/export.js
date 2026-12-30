import { money, fmt, date } from './ui.jsx'
export async function exportFile(format, run, stats, insights, source) {
  const rows = run
    ? run.result.rows
    : stats.trend.map(({ date, revenue, orders, customers, average, previous }) => ({
        date,
        revenue,
        orders,
        customers,
        average,
        previous_revenue: previous.revenue,
      }))
  const filename =
    'QueryPilot-' + (run ? 'query' : 'sales') + '-' + new Date().toISOString().slice(0, 10)
  if (format === 'csv') {
    const { default: Papa } = await import('papaparse')
    const blob = new Blob(['\uFEFF' + Papa.unparse(rows, { escapeFormulae: true })], {
      type: 'text/csv;charset=utf-8',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    return
  }
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
  let y = 0
  function page() {
    if (y) pdf.addPage()
    pdf.setFillColor('#6847ec')
    pdf.rect(0, 0, 595, 7, 'F')
    pdf
      .setFont('helvetica', 'bold')
      .setFontSize(15)
      .setTextColor('#6545de')
      .text('QueryPilot', 40, 45)
    pdf
      .setFontSize(9)
      .setTextColor('#666878')
      .text('ANALYTICS REPORT    /    ' + pdf.getNumberOfPages(), 555, 45, { align: 'right' })
    y = 80
  }
  function text(str, size = 11, bold = false, color = '#202139') {
    pdf
      .setFont('helvetica', bold ? 'bold' : 'normal')
      .setTextColor(color)
      .setFontSize(size)
    for (const line of pdf.splitTextToSize(String(str), 510)) {
      if (y > 785) {
        page()
        pdf
          .setFont('helvetica', bold ? 'bold' : 'normal')
          .setTextColor(color)
          .setFontSize(size)
      }
      pdf.text(line, 40, y)
      y += size * 1.42
    }
    y += 7
  }
  page()
  text(run ? run.question : 'Sales overview', 21, true)
  text(
    source +
      '   /   ' +
      (run
        ? date(run.created_at, true) + '   /   ' + run.result.model
        : date(stats.from, true) + ' - ' + date(stats.anchor, true) + '   /   USD'),
    10,
    false,
    '#737087'
  )
  if (!run) {
    text(
      money(stats.now.revenue, 2) +
        ' revenue    |    ' +
        fmt(stats.now.orders) +
        ' orders    |    ' +
        fmt(stats.now.customers) +
        ' customers',
      13,
      true
    )
    text('Average order value  ' + money(stats.now.average, 2))
    insights.forEach((i) => text(i))
  } else {
    text(run.result.insight, 12, true)
    if (run.result.aiReport) text('AI interpretation: ' + run.result.aiReport.summary)
  }
  const plot = rows.slice(0, 10),
    max = Math.max(1, ...plot.map((r) => Math.abs(r.value ?? r.revenue ?? 0)))
  if (plot.length > 1) {
    if (y + plot.length * 19 + 38 > 790) page()
    text(run ? 'Results preview' : 'Daily revenue preview', 13, true)
    plot.forEach((r) => {
      const n = r.value ?? r.revenue ?? 0
      pdf
        .setFont('helvetica', 'normal')
        .setFontSize(9)
        .setTextColor('#37354a')
        .text(String(r.label || r.date).slice(0, 25), 40, y)
      pdf
        .setFillColor(n < 0 ? '#dc6a7e' : '#7954ee')
        .roundedRect(187, y - 8, (Math.abs(n) / max) * 270, 9, 2, 2, 'F')
      pdf.text(fmt(n, 2), 555, y, { align: 'right' })
      y += 19
    })
    y += 14
  }
  text('Data', 15, true)
  const keys = Object.keys(rows[0] || {}),
    w = 510 / keys.length
  function tableRow(row, head) {
    pdf.setFont('helvetica', head ? 'bold' : 'normal').setFontSize(9)
    const data = keys.map((k) => pdf.splitTextToSize(String(head ? k : (row[k] ?? '-')), w - 8))
    const h = Math.max(...data.map((c) => c.length)) * 12 + 10
    if (y + h > 800) {
      page()
      if (!head) tableRow({}, true)
      pdf.setFont('helvetica', 'normal').setFontSize(9)
    }
    pdf.setFillColor(head ? '#ece8ff' : '#f8f8fc')
    pdf.rect(40, y - 10, 515, h - 1, 'F')
    data.forEach((cell, i) => pdf.text(cell, 45 + i * w, y + 2))
    y += h
  }
  if (keys.length) {
    tableRow({}, true)
    rows.forEach((r) => tableRow(r, false))
  }
  if (run) {
    y += 20
    text('Generated SQL', 14, true)
    text(run.result.sql, 9)
    text('Parameters: ' + JSON.stringify(run.result.params), 9)
  }
  pdf.save(filename + '.pdf')
}
