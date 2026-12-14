import { useEffect, useState } from 'react'
import { Download, Mail, Printer, FileDown } from 'lucide-react'
import { api } from '../../api/client'
import { Modal } from '../ui/Modal'
import { dateInputValue } from '../../utils/dateInput'
import { formatCurrencyPrecise } from '../../utils/format'
import type { Invoice, InvoicingSettings } from '../../types'

type Props = {
  invoice: Invoice | null
  canManage: boolean
  onNotice: (message: string) => void
  onError: (message: string) => void
  onInvoiceCreated?: (invoice: Invoice) => void
}

export function InvoiceProfessionalTools({ invoice, canManage, onNotice, onError, onInvoiceCreated }: Props) {
  const [settings, setSettings] = useState<InvoicingSettings | null>(null)
  const [emailOpen, setEmailOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([])
  const [reminders, setReminders] = useState<Array<Record<string, unknown>>>([])
  const [saving, setSaving] = useState(false)
  const [fromDate, setFromDate] = useState(dateInputValue(-90))
  const [toDate, setToDate] = useState(dateInputValue(0))
  const [emailForm, setEmailForm] = useState({ toEmail: '', subject: '', message: '' })
  const [settingsForm, setSettingsForm] = useState({
    gstin: '', pan: '', stateCode: '', taxRegime: 'gst_in', invoicePrefix: 'INV', draftPrefix: 'DRAFT',
    branchCode: 'HQ', bankName: '', bankAccountNo: '', bankIfsc: '', paymentUpi: '',
  })

  useEffect(() => {
    void api.getInvoicingSettings().then((data) => {
      setSettings(data)
      setSettingsForm({
        gstin: data.organization.gstin || '',
        pan: data.organization.pan || '',
        stateCode: data.organization.stateCode || '',
        taxRegime: data.organization.taxRegime || 'gst_in',
        invoicePrefix: data.organization.invoicePrefix || 'INV',
        draftPrefix: data.organization.draftPrefix || 'DRAFT',
        branchCode: data.organization.branchCode || 'HQ',
        bankName: data.organization.bankName || '',
        bankAccountNo: data.organization.bankAccountNo || '',
        bankIfsc: data.organization.bankIfsc || '',
        paymentUpi: data.organization.paymentUpi || '',
      })
    }).catch(() => { /* settings optional until migration */ })
  }, [])

  useEffect(() => {
    if (!invoice) {
      setHistory([])
      setReminders([])
      return
    }
    setEmailForm({
      toEmail: invoice.customerEmail || '',
      subject: `Invoice ${invoice.invoiceNo}`,
      message: `Dear ${invoice.customerName},\n\nPlease find invoice ${invoice.invoiceNo} attached.\n\nPayment link: ${invoice.paymentLinkUrl || ''}\n\nThank you.`,
    })
    void Promise.all([
      api.getInvoiceEmailHistory(invoice.id).catch(() => []),
      api.getInvoiceReminders(invoice.id).catch(() => []),
    ]).then(([emailHistory, reminderRows]) => {
      setHistory(emailHistory)
      setReminders(reminderRows)
    })
  }, [invoice])

  async function openPdf(download = false) {
    if (!invoice) return
    try {
      const blob = await api.fetchInvoicePdfBlob(invoice.id, download)
      const url = URL.createObjectURL(blob)
      if (download) {
        const a = document.createElement('a')
        a.href = url
        a.download = `${invoice.invoiceNo}.pdf`
        a.click()
      } else {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not generate PDF')
    }
  }

  async function printPdf() {
    if (!invoice) return
    try {
      const blob = await api.fetchInvoicePdfBlob(invoice.id, false)
      const url = URL.createObjectURL(blob)
      const frame = document.createElement('iframe')
      frame.style.display = 'none'
      frame.src = url
      document.body.appendChild(frame)
      frame.onload = () => {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not print PDF')
    }
  }

  async function sendEmail() {
    if (!invoice || saving) return
    setSaving(true)
    try {
      const result = await api.sendInvoiceEmail(invoice.id, emailForm)
      onNotice(result.message || `Email ${result.status}`)
      setHistory(await api.getInvoiceEmailHistory(invoice.id))
      setEmailOpen(false)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Email failed')
    } finally {
      setSaving(false)
    }
  }

  async function sendReminder() {
    if (!invoice || saving) return
    setSaving(true)
    try {
      await api.sendInvoiceReminder(invoice.id, {
        toEmail: emailForm.toEmail || invoice.customerEmail,
        subject: `Payment reminder: ${invoice.invoiceNo}`,
        message: emailForm.message,
      })
      setReminders(await api.getInvoiceReminders(invoice.id))
      setHistory(await api.getInvoiceEmailHistory(invoice.id))
      onNotice('Reminder recorded and emailed when SMTP is configured.')
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Reminder failed')
    } finally {
      setSaving(false)
    }
  }

  async function createCreditNote() {
    if (!invoice || saving) return
    const reason = window.prompt('Credit reason', 'Invoice correction / sales return') || 'Invoice correction'
    if (!window.confirm(`Create a credit note against ${invoice.invoiceNo}? It will require approval before credit is applied.`)) return
    setSaving(true)
    try {
      const created = await api.createCreditNoteAdvanced(invoice.id, {
        requireApproval: true,
        creditReason: reason,
        creditReasonCode: 'correction',
        isSalesReturn: /return/i.test(reason),
        documents: [{ fileName: 'credit-support.txt', notes: reason, docType: 'credit_support' }],
      })
      onInvoiceCreated?.(created)
      onNotice(`Credit note ${created.draftNo || created.invoiceNo} submitted for approval.`)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create credit note')
    } finally {
      setSaving(false)
    }
  }

  async function approveSelectedCreditNote(decision: 'approve' | 'reject') {
    if (!invoice || saving) return
    setSaving(true)
    try {
      const updated = await api.approveCreditNote(invoice.id, {
        decision,
        applyToOriginal: decision === 'approve',
        rejectedReason: decision === 'reject' ? 'Rejected by finance' : undefined,
      })
      onInvoiceCreated?.(updated)
      onNotice(decision === 'approve' ? `Credit note ${updated.invoiceNo} approved and credited.` : 'Credit note rejected.')
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Approval failed')
    } finally {
      setSaving(false)
    }
  }

  async function exportReport(kind: 'invoices' | 'credit-notes' | 'gstr1' | 'gstr3b') {
    try {
      const blob = await api.exportGstRegister(kind, fromDate, toDate, 'csv') as Blob
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${kind}-${fromDate}-to-${toDate}.csv`
      a.click()
      URL.revokeObjectURL(url)
      onNotice(`${kind} export downloaded.`)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Export failed')
    }
  }

  async function saveSettings() {
    setSaving(true)
    try {
      await api.updateInvoicingSettings(settingsForm)
      const refreshed = await api.getInvoicingSettings()
      setSettings(refreshed)
      setSettingsOpen(false)
      onNotice('Invoicing settings saved.')
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save settings')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="invoice-professional">
      <div className="invoice-actions" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
        <button className="btn btn-secondary" type="button" disabled={!invoice} onClick={() => void openPdf(false)}>Preview PDF</button>
        <button className="btn btn-secondary" type="button" disabled={!invoice} onClick={() => void openPdf(true)}><Download size={14} /> Download</button>
        <button className="btn btn-secondary" type="button" disabled={!invoice} onClick={() => void printPdf()}><Printer size={14} /> Print</button>
        {canManage ? (
          <>
            <button className="btn btn-secondary" type="button" disabled={!invoice} onClick={() => setEmailOpen(true)}><Mail size={14} /> Email</button>
            <button className="btn btn-secondary" type="button" disabled={!invoice || invoice.status === 'draft' || invoice.documentType === 'credit_note'} onClick={() => void createCreditNote()}>Credit note</button>
            {invoice?.documentType === 'credit_note' && invoice.approvalStatus === 'pending_approval' ? (
              <>
                <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void approveSelectedCreditNote('approve')}>Approve CN</button>
                <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => void approveSelectedCreditNote('reject')}>Reject CN</button>
              </>
            ) : null}
            <button className="btn btn-secondary" type="button" onClick={() => setSettingsOpen(true)}>GST / numbering</button>
          </>
        ) : null}
      </div>

      {invoice ? (
        <div className="stack" style={{ marginTop: '0.75rem' }}>
          <div className="lead-contact-grid">
            <div><small>Document type</small><span>{invoice.documentType || 'tax_invoice'}</span></div>
            <div><small>GSTIN (customer)</small><span className="mono">{invoice.customerGstin || '—'}</span></div>
            <div><small>Place of supply</small><span>{invoice.placeOfSupply || '—'}</span></div>
            <div><small>Supply</small><span>{invoice.supplyType || '—'}{invoice.reverseCharge ? ' · RCM' : ''}</span></div>
            <div><small>FY / Branch</small><span>{invoice.financialYear || '—'} / {invoice.branchCode || '—'}</span></div>
            <div><small>Draft ref</small><span className="mono">{invoice.draftNo || '—'}</span></div>
            <div><small>CGST</small><span>{formatCurrencyPrecise(invoice.cgstAmount || 0)}</span></div>
            <div><small>SGST</small><span>{formatCurrencyPrecise(invoice.sgstAmount || 0)}</span></div>
            <div><small>IGST</small><span>{formatCurrencyPrecise(invoice.igstAmount || 0)}</span></div>
            <div><small>CESS</small><span>{formatCurrencyPrecise(invoice.cessAmount || 0)}</span></div>
            <div><small>Payment link</small><span className="mono">{invoice.paymentLinkUrl ? 'Available' : '—'}</span></div>
            <div><small>Email opens / clicks</small><span>{invoice.emailOpenCount || 0} / {invoice.emailClickCount || 0}</span></div>
          </div>

          <div className="invoice-detail-section">
            <h3>Email & reminder history</h3>
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>When</th><th>Type</th><th>To</th><th>Status</th><th>Subject</th></tr></thead>
                <tbody>
                  {history.length ? history.map((row) => (
                    <tr key={String(row.id)}>
                      <td>{String(row.createdAt || '').slice(0, 19).replace('T', ' ')}</td>
                      <td>{String(row.eventType)}</td>
                      <td>{String(row.toEmail || '—')}</td>
                      <td>{String(row.status)}</td>
                      <td>{String(row.subject || '—')}</td>
                    </tr>
                  )) : <tr><td colSpan={5}>No email events yet.</td></tr>}
                </tbody>
              </table>
            </div>
            {reminders.length ? (
              <p className="muted" style={{ marginTop: '0.5rem' }}>
                Reminders: {reminders.map((r) => `${String(r.status)} (${String(r.scheduledFor || '').slice(0, 10)})`).join(', ')}
              </p>
            ) : null}
            {canManage && invoice ? (
              <button className="btn btn-secondary" type="button" style={{ marginTop: '0.5rem' }} disabled={saving} onClick={() => void sendReminder()}>
                Send payment reminder
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="invoice-detail-section" style={{ marginTop: '1rem' }}>
        <h3>GST registers & returns</h3>
        <div className="form-grid" style={{ marginBottom: '0.75rem' }}>
          <div className="form-row"><label>From</label><input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} /></div>
          <div className="form-row"><label>To</label><input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} /></div>
        </div>
        <div className="invoice-actions" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
          <button className="btn btn-secondary" type="button" onClick={() => void exportReport('invoices')}><FileDown size={14} /> Invoice register</button>
          <button className="btn btn-secondary" type="button" onClick={() => void exportReport('credit-notes')}><FileDown size={14} /> Credit note register</button>
          <button className="btn btn-secondary" type="button" onClick={() => void exportReport('gstr1')}><FileDown size={14} /> GSTR-1</button>
          <button className="btn btn-secondary" type="button" onClick={() => void exportReport('gstr3b')}><FileDown size={14} /> GSTR-3B</button>
        </div>
        {settings ? (
          <p className="muted" style={{ marginTop: '0.5rem' }}>
            Tax regime: {settings.organization.taxRegime} · Prefix {settings.organization.invoicePrefix}/{settings.organization.draftPrefix} · Branch {settings.organization.branchCode} · {settings.taxRules.length} tax rules
          </p>
        ) : null}
      </div>

      <Modal title="Email invoice" open={emailOpen} onClose={() => setEmailOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setEmailOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={saving || !emailForm.toEmail} onClick={() => void sendEmail()}>{saving ? 'Sending…' : 'Send with PDF'}</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>To</label><input value={emailForm.toEmail} onChange={(e) => setEmailForm({ ...emailForm, toEmail: e.target.value })} /></div>
          <div className="form-row"><label>Subject</label><input value={emailForm.subject} onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })} /></div>
          <div className="form-row" style={{ gridColumn: '1 / -1' }}><label>Message</label><textarea rows={6} value={emailForm.message} onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })} /></div>
        </div>
      </Modal>

      <Modal title="GST, bank & numbering settings" open={settingsOpen} onClose={() => setSettingsOpen(false)} footer={<>
        <button className="btn btn-secondary" type="button" onClick={() => setSettingsOpen(false)}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void saveSettings()}>{saving ? 'Saving…' : 'Save settings'}</button>
      </>}>
        <div className="form-grid">
          <div className="form-row"><label>Tax regime</label><select value={settingsForm.taxRegime} onChange={(e) => setSettingsForm({ ...settingsForm, taxRegime: e.target.value })}><option value="gst_in">Indian GST</option><option value="simple">Simple %</option></select></div>
          <div className="form-row"><label>Company GSTIN</label><input value={settingsForm.gstin} onChange={(e) => setSettingsForm({ ...settingsForm, gstin: e.target.value })} /></div>
          <div className="form-row"><label>PAN</label><input value={settingsForm.pan} onChange={(e) => setSettingsForm({ ...settingsForm, pan: e.target.value })} /></div>
          <div className="form-row"><label>State code</label><input value={settingsForm.stateCode} onChange={(e) => setSettingsForm({ ...settingsForm, stateCode: e.target.value })} placeholder="29" /></div>
          <div className="form-row"><label>Invoice prefix</label><input value={settingsForm.invoicePrefix} onChange={(e) => setSettingsForm({ ...settingsForm, invoicePrefix: e.target.value })} /></div>
          <div className="form-row"><label>Draft prefix</label><input value={settingsForm.draftPrefix} onChange={(e) => setSettingsForm({ ...settingsForm, draftPrefix: e.target.value })} /></div>
          <div className="form-row"><label>Branch code</label><input value={settingsForm.branchCode} onChange={(e) => setSettingsForm({ ...settingsForm, branchCode: e.target.value })} /></div>
          <div className="form-row"><label>Bank name</label><input value={settingsForm.bankName} onChange={(e) => setSettingsForm({ ...settingsForm, bankName: e.target.value })} /></div>
          <div className="form-row"><label>Bank account</label><input value={settingsForm.bankAccountNo} onChange={(e) => setSettingsForm({ ...settingsForm, bankAccountNo: e.target.value })} /></div>
          <div className="form-row"><label>IFSC</label><input value={settingsForm.bankIfsc} onChange={(e) => setSettingsForm({ ...settingsForm, bankIfsc: e.target.value })} /></div>
          <div className="form-row"><label>UPI</label><input value={settingsForm.paymentUpi} onChange={(e) => setSettingsForm({ ...settingsForm, paymentUpi: e.target.value })} /></div>
        </div>
      </Modal>
    </div>
  )
}
