import { useEffect, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useToastMessage } from '../components/ui/ToastProvider'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Invoice } from '../types'

export function Reports() {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const setError = useToastMessage('error')

  useEffect(() => {
    api.getInvoices().then(setInvoices).catch((err) => setError(err instanceof Error ? err.message : 'Could not load reports')).finally(() => setLoading(false))
  }, [])

  const filtered = useMemo(() => invoices.filter((invoice) => {
    const matchesQuery = !query || invoice.invoiceNo.toLowerCase().includes(query.toLowerCase()) || invoice.customerName.toLowerCase().includes(query.toLowerCase())
    const matchesStatus = status === 'all' || invoice.status === status
    const matchesFrom = !fromDate || invoice.invoiceDate >= fromDate
    const matchesTo = !toDate || invoice.invoiceDate <= toDate
    return matchesQuery && matchesStatus && matchesFrom && matchesTo
  }), [invoices, query, status, fromDate, toDate])

  const invoiceTotal = filtered.reduce((sum, invoice) => sum + invoice.totalAmount, 0)
  const taxTotal = filtered.reduce((sum, invoice) => sum + invoice.taxAmount, 0)
  const outstanding = filtered.reduce((sum, invoice) => sum + invoice.balanceDue, 0)
  const collected = filtered.reduce((sum, invoice) => sum + invoice.amountPaid, 0)

  function exportCsv() {
    const rows = [
      ['Invoice', 'Customer', 'Invoice date', 'Due date', 'Status', 'Subtotal', 'Tax', 'Total', 'Paid', 'Outstanding'],
      ...filtered.map((invoice) => [invoice.invoiceNo, invoice.customerName, invoice.invoiceDate, invoice.dueDate, invoice.status, invoice.subtotal, invoice.taxAmount, invoice.totalAmount, invoice.amountPaid, invoice.balanceDue]),
    ]
    const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'invoice-reports.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return <div>
    <PageHeader title="Reports & Analytics" subtitle="Analyze invoicing, tax, collections, and outstanding balances." actions={<button className="btn btn-primary" type="button" disabled={!filtered.length} onClick={exportCsv}><Download size={16} /> Export report</button>} />
    <div className="stats-grid">
      <StatCard label="Invoice reports" value={formatCurrencyPrecise(invoiceTotal)} />
      <StatCard label="Tax reports" value={formatCurrencyPrecise(taxTotal)} />
      <StatCard label="Outstanding balance" value={formatCurrencyPrecise(outstanding)} />
      <StatCard label="Payment collections" value={formatCurrencyPrecise(collected)} />
    </div>
    <section className="panel">
      <div className="toolbar lead-toolbar">
        <label className="field"><Search size={15} /><input aria-label="Search report" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invoice or customer" /></label>
        <label className="field"><select aria-label="Filter report status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="sent">Sent</option><option value="partial">Partial</option><option value="paid">Paid</option><option value="overdue">Overdue</option><option value="void">Void</option></select></label>
        <label className="field"><span>From</span><input aria-label="Report from date" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
        <label className="field"><span>To</span><input aria-label="Report to date" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
      </div>
      <div className="table-wrap"><table className="data"><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Status</th><th>Tax</th><th>Total</th><th>Paid</th><th>Outstanding</th></tr></thead><tbody>
        {filtered.map((invoice) => <tr key={invoice.id}><td className="mono">{invoice.invoiceNo}</td><td>{invoice.customerName}</td><td>{formatDate(invoice.invoiceDate)}</td><td><StatusBadge value={invoice.status} /></td><td>{formatCurrencyPrecise(invoice.taxAmount)}</td><td>{formatCurrencyPrecise(invoice.totalAmount)}</td><td>{formatCurrencyPrecise(invoice.amountPaid)}</td><td>{formatCurrencyPrecise(invoice.balanceDue)}</td></tr>)}
        {!filtered.length && <tr><td colSpan={8} className="empty">{loading ? 'Loading reports…' : 'No invoice reports match these filters.'}</td></tr>}
      </tbody></table></div>
    </section>
  </div>
}
