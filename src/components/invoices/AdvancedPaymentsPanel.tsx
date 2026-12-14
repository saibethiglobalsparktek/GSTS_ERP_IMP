import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { api } from '../../api/client'
import { Modal } from '../ui/Modal'
import { dateInputValue } from '../../utils/dateInput'
import { formatCurrencyPrecise, formatDate } from '../../utils/format'
import type { Customer, CustomerPayment, Invoice } from '../../types'

type Props = {
  customers: Customer[]
  invoices: Invoice[]
  canManage: boolean
  onNotice: (message: string) => void
  onError: (message: string) => void
  onPaymentsChanged?: () => void
}

export function AdvancedPaymentsPanel({ customers, invoices, canManage, onNotice, onError, onPaymentsChanged }: Props) {
  const [payments, setPayments] = useState<CustomerPayment[]>([])
  const [refunds, setRefunds] = useState<Array<Record<string, unknown>>>([])
  const [statements, setStatements] = useState<Array<Record<string, unknown>>>([])
  const [bankAccounts, setBankAccounts] = useState<Array<Record<string, unknown>>>([])
  const [statementLines, setStatementLines] = useState<Array<Record<string, unknown>>>([])
  const [selectedStatementId, setSelectedStatementId] = useState('')
  const [open, setOpen] = useState(false)
  const [creditOpen, setCreditOpen] = useState(false)
  const [refundOpen, setRefundOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    customerId: '',
    amount: '',
    method: 'bank_transfer',
    reference: '',
    paymentDate: dateInputValue(0),
    notes: '',
    forceDuplicate: false,
  })
  const [allocationDraft, setAllocationDraft] = useState<Record<string, string>>({})
  const [creditForm, setCreditForm] = useState({ customerId: '', invoiceId: '', amount: '' })
  const [refundForm, setRefundForm] = useState({ customerId: '', amount: '', method: 'bank_transfer', reason: '' })
  const [importForm, setImportForm] = useState({
    bankAccountId: '',
    statementDate: dateInputValue(0),
    csvText: 'date,description,reference,amount\n2026-03-01,NEFT receipt,REF1,15000',
  })

  async function reload() {
    const [paymentRows, refundRows, accountRows, statementRows] = await Promise.all([
      api.getCustomerPayments(),
      api.getPaymentRefunds(),
      api.getBankAccounts(),
      api.getBankStatements(),
    ])
    setPayments(paymentRows)
    setRefunds(refundRows)
    setBankAccounts(accountRows)
    setStatements(statementRows)
    if (!form.customerId && customers[0]) setForm((f) => ({ ...f, customerId: customers[0].id }))
    if (!importForm.bankAccountId && accountRows[0]) {
      setImportForm((f) => ({ ...f, bankAccountId: String(accountRows[0].id) }))
    }
  }

  useEffect(() => {
    void reload().catch((err) => onError(err instanceof Error ? err.message : 'Failed to load payments'))
  }, [])

  useEffect(() => {
    if (!selectedStatementId) {
      setStatementLines([])
      return
    }
    void api.getBankStatementLines(selectedStatementId).then(setStatementLines).catch(() => setStatementLines([]))
  }, [selectedStatementId])

  const openInvoices = useMemo(
    () => invoices.filter((invoice) => ['sent', 'partial', 'overdue'].includes(invoice.status) && invoice.documentType !== 'credit_note' && invoice.balanceDue > 0),
    [invoices],
  )
  const customerOpenInvoices = openInvoices.filter((invoice) => invoice.customerId === form.customerId)
  const allocationTotal = Object.entries(allocationDraft).reduce((sum, [, value]) => sum + Number(value || 0), 0)
  const selectedCustomer = customers.find((customer) => customer.id === form.customerId)

  async function submitPayment() {
    if (saving) return
    setSaving(true)
    try {
      const allocations = Object.entries(allocationDraft)
        .filter(([, value]) => Number(value) > 0)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: Number(amount) }))
      const created = await api.createCustomerPayment({
        ...form,
        amount: Number(form.amount),
        allocations,
        allowAdvance: true,
      })
      onNotice(`Payment ${created.paymentNo} posted${created.unallocatedAmount ? ` · advance ${formatCurrencyPrecise(created.unallocatedAmount)}` : ''}`)
      setOpen(false)
      setAllocationDraft({})
      await reload()
      onPaymentsChanged?.()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Payment failed'
      if (message.includes('duplicate')) {
        setForm((f) => ({ ...f, forceDuplicate: true }))
        onError(`${message} Enable force duplicate and retry if this is intentional.`)
      } else {
        onError(message)
      }
    } finally {
      setSaving(false)
    }
  }

  async function openReceipt(paymentId: string, download = false) {
    try {
      const blob = await api.fetchPaymentReceiptPdf(paymentId, download)
      const url = URL.createObjectURL(blob)
      if (download) {
        const a = document.createElement('a')
        a.href = url
        a.download = `receipt-${paymentId}.pdf`
        a.click()
      } else {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Receipt failed')
    }
  }

  async function reversePayment(payment: CustomerPayment) {
    if (!window.confirm(`Reverse payment ${payment.paymentNo}?`)) return
    try {
      await api.reverseCustomerPayment(payment.id, { reason: 'Manual reversal' })
      onNotice(`Payment ${payment.paymentNo} reversed`)
      await reload()
      onPaymentsChanged?.()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Reversal failed')
    }
  }

  async function applyCredit() {
    setSaving(true)
    try {
      const result = await api.applyCustomerCredit(creditForm.customerId, {
        allocations: [{ invoiceId: creditForm.invoiceId, amount: Number(creditForm.amount) }],
      })
      onNotice(`Applied ${formatCurrencyPrecise(result.applied)}. Credit balance ${formatCurrencyPrecise(result.creditBalance)}`)
      setCreditOpen(false)
      onPaymentsChanged?.()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not apply credit')
    } finally {
      setSaving(false)
    }
  }

  async function requestRefund() {
    setSaving(true)
    try {
      const created = await api.createPaymentRefund({
        customerId: refundForm.customerId,
        amount: Number(refundForm.amount),
        method: refundForm.method,
        reason: refundForm.reason,
      })
      onNotice(`Refund ${created.refundNo} submitted for authorization`)
      setRefundOpen(false)
      await reload()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Refund request failed')
    } finally {
      setSaving(false)
    }
  }

  async function authorizeRefund(id: string, decision: 'approve' | 'reject') {
    try {
      await api.authorizePaymentRefund(id, { decision })
      onNotice(`Refund ${decision === 'approve' ? 'authorized' : 'rejected'}`)
      await reload()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Authorization failed')
    }
  }

  async function importStatement() {
    setSaving(true)
    try {
      const lines = importForm.csvText
        .trim()
        .split(/\r?\n/)
        .slice(1)
        .map((line) => {
          const [date, description, reference, amount] = line.split(',').map((part) => part.trim())
          return { date, description, reference, amount: Number(amount) }
        })
        .filter((line) => line.date && Number.isFinite(line.amount))
      const created = await api.importBankStatement({
        bankAccountId: importForm.bankAccountId,
        statementDate: importForm.statementDate,
        sourceName: 'csv_paste',
        lines,
      })
      onNotice(`Imported statement with ${created.lineCount} lines`)
      setImportOpen(false)
      await reload()
      setSelectedStatementId(created.id)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setSaving(false)
    }
  }

  async function matchLine(lineId: string, paymentId: string) {
    try {
      await api.matchBankStatementLine(lineId, paymentId)
      onNotice('Bank line matched')
      setStatementLines(await api.getBankStatementLines(selectedStatementId))
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Match failed')
    }
  }

  return (
    <section className="panel" style={{ marginTop: '1rem' }}>
      <div className="panel-header">
        <h2>Payments, credits & bank reconciliation</h2>
        {canManage ? (
          <div className="invoice-actions" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
            <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>Receive payment</button>
            <button className="btn btn-secondary" type="button" onClick={() => setCreditOpen(true)}>Apply credit</button>
            <button className="btn btn-secondary" type="button" onClick={() => setRefundOpen(true)}>Request refund</button>
            <button className="btn btn-secondary" type="button" onClick={() => setImportOpen(true)}>Import bank statement</button>
          </div>
        ) : null}
      </div>

      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Receipt</th>
              <th>Customer</th>
              <th>Date</th>
              <th>Amount</th>
              <th>Unallocated</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id}>
                <td className="mono">{payment.receiptNo || payment.paymentNo}{payment.duplicateWarning ? ' ⚠' : ''}{payment.isAdvance ? ' · advance' : ''}</td>
                <td>{payment.customerName}</td>
                <td>{formatDate(String(payment.paymentDate))}</td>
                <td>{formatCurrencyPrecise(payment.amount)}</td>
                <td>{formatCurrencyPrecise(payment.unallocatedAmount)}</td>
                <td>{payment.status}</td>
                <td>
                  <button className="btn btn-secondary" type="button" onClick={() => void openReceipt(payment.id, false)}>Receipt</button>{' '}
                  <button className="btn btn-secondary" type="button" onClick={() => void openReceipt(payment.id, true)}><Download size={14} /></button>{' '}
                  {canManage && payment.status === 'posted' ? (
                    <button className="btn btn-secondary" type="button" onClick={() => void reversePayment(payment)}>Reverse</button>
                  ) : null}
                </td>
              </tr>
            ))}
            {!payments.length ? <tr><td colSpan={7}>No customer payments yet.</td></tr> : null}
          </tbody>
        </table>
      </div>

      <div className="grid-2" style={{ marginTop: '1rem' }}>
        <div>
          <h3>Refund authorizations</h3>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Refund</th><th>Customer</th><th>Amount</th><th>Status</th><th /></tr></thead>
              <tbody>
                {refunds.map((refund) => (
                  <tr key={String(refund.id)}>
                    <td className="mono">{String(refund.refundNo)}</td>
                    <td>{String(refund.customerName || '')}</td>
                    <td>{formatCurrencyPrecise(Number(refund.amount || 0))}</td>
                    <td>{String(refund.status)}</td>
                    <td>
                      {canManage && refund.status === 'pending_authorization' ? (
                        <>
                          <button className="btn btn-primary" type="button" onClick={() => void authorizeRefund(String(refund.id), 'approve')}>Authorize</button>{' '}
                          <button className="btn btn-secondary" type="button" onClick={() => void authorizeRefund(String(refund.id), 'reject')}>Reject</button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {!refunds.length ? <tr><td colSpan={5}>No refunds.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h3>Bank statements</h3>
          <label className="field">
            <select value={selectedStatementId} onChange={(e) => setSelectedStatementId(e.target.value)}>
              <option value="">Select statement</option>
              {statements.map((statement) => (
                <option key={String(statement.id)} value={String(statement.id)}>
                  {String(statement.accountName)} · {String(statement.statementDate).slice(0, 10)} · unmatched {String(statement.unmatchedCount)}
                </option>
              ))}
            </select>
          </label>
          <div className="table-wrap" style={{ marginTop: '0.5rem' }}>
            <table className="data">
              <thead><tr><th>Date</th><th>Description</th><th>Amount</th><th>Status</th><th /></tr></thead>
              <tbody>
                {statementLines.map((line) => (
                  <tr key={String(line.id)}>
                    <td>{String(line.lineDate).slice(0, 10)}</td>
                    <td>{String(line.description || line.reference || '—')}</td>
                    <td>{formatCurrencyPrecise(Number(line.amount || 0))}</td>
                    <td>{String(line.status)}</td>
                    <td>
                      {canManage && line.status === 'unmatched' && payments[0] ? (
                        <button className="btn btn-secondary" type="button" onClick={() => void matchLine(String(line.id), payments[0].id)}>
                          Match latest payment
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
                {!statementLines.length ? <tr><td colSpan={5}>Select a statement to review lines.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal title="Receive customer payment" open={open} onClose={() => setOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={saving || !form.customerId || Number(form.amount) <= 0} onClick={() => void submitPayment()}>
          {saving ? 'Posting…' : form.forceDuplicate ? 'Post anyway' : 'Post payment'}
        </button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Customer</label>
            <select value={form.customerId} onChange={(e) => { setForm({ ...form, customerId: e.target.value, forceDuplicate: false }); setAllocationDraft({}) }}>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · credit {formatCurrencyPrecise(customer.creditBalance || 0)}</option>)}
            </select>
          </div>
          <div className="form-row"><label>Amount</label><input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value, forceDuplicate: false })} /></div>
          <div className="form-row"><label>Date</label><input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} /></div>
          <div className="form-row"><label>Method</label>
            <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              <option value="bank_transfer">Bank transfer</option>
              <option value="upi">UPI</option>
              <option value="check">Check</option>
              <option value="card">Card</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="form-row"><label>Reference</label><input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value, forceDuplicate: false })} /></div>
          <div className="form-row"><label>Notes</label><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
        {selectedCustomer ? <p className="muted">Unallocated remainder becomes customer advance/credit. Allocated {formatCurrencyPrecise(allocationTotal)} of {formatCurrencyPrecise(Number(form.amount || 0))}.</p> : null}
        <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
          <table className="data">
            <thead><tr><th>Open invoice</th><th>Balance</th><th>Allocate</th></tr></thead>
            <tbody>
              {customerOpenInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td className="mono">{invoice.invoiceNo}</td>
                  <td>{formatCurrencyPrecise(invoice.balanceDue)}</td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      max={invoice.balanceDue}
                      step="0.01"
                      value={allocationDraft[invoice.id] || ''}
                      onChange={(e) => setAllocationDraft((current) => ({ ...current, [invoice.id]: e.target.value }))}
                    />
                  </td>
                </tr>
              ))}
              {!customerOpenInvoices.length ? <tr><td colSpan={3}>No open invoices — payment will post as advance credit.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Modal>

      <Modal title="Apply customer credit" open={creditOpen} onClose={() => setCreditOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setCreditOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void applyCredit()}>Apply</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Customer</label>
            <select value={creditForm.customerId} onChange={(e) => setCreditForm({ ...creditForm, customerId: e.target.value })}>
              <option value="">Select</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {formatCurrencyPrecise(customer.creditBalance || 0)}</option>)}
            </select>
          </div>
          <div className="form-row"><label>Invoice</label>
            <select value={creditForm.invoiceId} onChange={(e) => setCreditForm({ ...creditForm, invoiceId: e.target.value })}>
              <option value="">Select</option>
              {openInvoices.filter((invoice) => invoice.customerId === creditForm.customerId).map((invoice) => (
                <option key={invoice.id} value={invoice.id}>{invoice.invoiceNo} · due {formatCurrencyPrecise(invoice.balanceDue)}</option>
              ))}
            </select>
          </div>
          <div className="form-row"><label>Amount</label><input type="number" min="0.01" step="0.01" value={creditForm.amount} onChange={(e) => setCreditForm({ ...creditForm, amount: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal title="Request refund" open={refundOpen} onClose={() => setRefundOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setRefundOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void requestRefund()}>Submit for authorization</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Customer</label>
            <select value={refundForm.customerId} onChange={(e) => setRefundForm({ ...refundForm, customerId: e.target.value })}>
              <option value="">Select</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select>
          </div>
          <div className="form-row"><label>Amount</label><input type="number" min="0.01" step="0.01" value={refundForm.amount} onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })} /></div>
          <div className="form-row"><label>Method</label>
            <select value={refundForm.method} onChange={(e) => setRefundForm({ ...refundForm, method: e.target.value })}>
              <option value="bank_transfer">Bank transfer</option>
              <option value="upi">UPI</option>
              <option value="check">Check</option>
              <option value="cash">Cash</option>
            </select>
          </div>
          <div className="form-row"><label>Reason</label><input value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal title="Import bank statement (CSV)" open={importOpen} onClose={() => setImportOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setImportOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void importStatement()}>Import</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Bank account</label>
            <select value={importForm.bankAccountId} onChange={(e) => setImportForm({ ...importForm, bankAccountId: e.target.value })}>
              {bankAccounts.map((account) => <option key={String(account.id)} value={String(account.id)}>{String(account.name)}</option>)}
            </select>
          </div>
          <div className="form-row"><label>Statement date</label><input type="date" value={importForm.statementDate} onChange={(e) => setImportForm({ ...importForm, statementDate: e.target.value })} /></div>
          <div className="form-row" style={{ gridColumn: '1 / -1' }}>
            <label>CSV lines</label>
            <textarea rows={8} value={importForm.csvText} onChange={(e) => setImportForm({ ...importForm, csvText: e.target.value })} />
          </div>
        </div>
      </Modal>
    </section>
  )
}
