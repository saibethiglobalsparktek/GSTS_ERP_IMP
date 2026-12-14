import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, CircleCheck, MessageSquare, Plus, Settings, UserRound } from 'lucide-react'
import { api } from '../api/client'
import { useAuth } from '../auth/AuthGate'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useToastMessage } from '../components/ui/ToastProvider'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import { dateInputValue } from '../utils/dateInput'
import type { ArAgingReport, ArCollectionData, ArSettings } from '../types'

type ActivityHistory = {
  notes?: Array<Record<string, unknown>>
  tasks?: Array<Record<string, unknown>>
  communications?: Array<Record<string, unknown>>
}

export function Receivables() {
  const { user } = useAuth()
  const canApproveCredit = user.role === 'admin'
  const setError = useToastMessage('error')
  const setNotice = useToastMessage('success')
  const [aging, setAging] = useState<ArAgingReport | null>(null)
  const [collections, setCollections] = useState<ArCollectionData>({ invoices: [], tasks: [], owners: [] })
  const [settings, setSettings] = useState<ArSettings | null>(null)
  const [reminderHistory, setReminderHistory] = useState<Array<Record<string, unknown>>>([])
  const [overrideRequests, setOverrideRequests] = useState<Array<Record<string, unknown>>>([])
  const [serviceRequests, setServiceRequests] = useState<Array<Record<string, unknown>>>([])
  const [milestones, setMilestones] = useState<Array<Record<string, unknown>>>([])
  const [contracts, setContracts] = useState<Array<{ id: string; contractNo: string; name: string; customerName: string; status: string }>>([])
  const [activityHistory, setActivityHistory] = useState<ActivityHistory | null>(null)
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('')
  const [asOf, setAsOf] = useState(dateInputValue(0))
  const [scheduleInput, setScheduleInput] = useState('-3, 0, 7, 30')
  const [noteOpen, setNoteOpen] = useState(false)
  const [taskOpen, setTaskOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [noteForm, setNoteForm] = useState({
    note: '',
    promisedToPayDate: '',
    nextFollowUpAt: '',
    ownerId: '',
  })
  const [taskForm, setTaskForm] = useState({ title: '', dueAt: '', ownerId: '' })
  const [historyOpen, setHistoryOpen] = useState(false)
  const [milestoneOpen, setMilestoneOpen] = useState(false)
  const [milestoneForm, setMilestoneForm] = useState({ contractId: '', name: '', amount: '', dueDate: '' })

  async function reload() {
    const [report, collectionData, arSettings, reminders, overrides, requestRows, milestoneRows, contractRows] = await Promise.all([
      api.getARAging(asOf),
      api.getARCollections(),
      api.getARSettings(),
      api.getARReminderHistory(),
      api.getCreditOverrideRequests(),
      api.getBillableServiceRequests(),
      api.getBillableMilestones(),
      api.getContracts(),
    ])
    setAging(report)
    setCollections(collectionData)
    setSettings(arSettings)
    setScheduleInput(arSettings.reminderSchedule.map((entry) => entry.daysFromDue).join(', ') || '-3, 0, 7, 30')
    setReminderHistory(reminders)
    setOverrideRequests(overrides)
    setServiceRequests(requestRows)
    setMilestones(milestoneRows)
    setContracts(contractRows)
    if (!milestoneForm.contractId) {
      const activeContract = contractRows.find((contract) => contract.status === 'active')
      if (activeContract) setMilestoneForm((form) => ({ ...form, contractId: activeContract.id }))
    }
  }

  useEffect(() => {
    void reload().catch((err) => setError(err instanceof Error ? err.message : 'Could not load accounts receivable'))
  }, [])

  useEffect(() => {
    let active = true
    void api.getARAging(asOf).then((report) => {
      if (active) setAging(report)
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : 'Could not refresh AR aging')
    })
    return () => { active = false }
  }, [asOf])

  const selectedInvoice = collections.invoices.find((invoice) => invoice.id === selectedInvoiceId)
  const openTasks = useMemo(() => collections.tasks.filter((task) => task.status === 'open'), [collections.tasks])

  async function saveNote() {
    if (!selectedInvoice || saving) return
    setSaving(true)
    try {
      await api.addARCollectionNote({
        customerId: selectedInvoice.customerId,
        invoiceId: selectedInvoice.id,
        ...noteForm,
        nextFollowUpAt: noteForm.nextFollowUpAt || undefined,
        promisedToPayDate: noteForm.promisedToPayDate || undefined,
        ownerId: noteForm.ownerId || selectedInvoice.collectionOwnerId || undefined,
      })
      setNoteOpen(false)
      setNoteForm({ note: '', promisedToPayDate: '', nextFollowUpAt: '', ownerId: '' })
      setActivityHistory(await api.getARCollectionHistory(selectedInvoice.customerId) as ActivityHistory)
      await reload()
      setNotice('Collection note saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save collection note')
    } finally {
      setSaving(false)
    }
  }

  async function saveTask() {
    if (!selectedInvoice || saving) return
    setSaving(true)
    try {
      await api.createARCollectionTask({
        customerId: selectedInvoice.customerId,
        invoiceId: selectedInvoice.id,
        title: taskForm.title,
        dueAt: taskForm.dueAt,
        ownerId: taskForm.ownerId || undefined,
      })
      setTaskOpen(false)
      setTaskForm({ title: '', dueAt: '', ownerId: '' })
      await reload()
      setNotice('Collection follow-up task created.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create collection task')
    } finally {
      setSaving(false)
    }
  }

  async function updateTaskStatus(id: string) {
    try {
      await api.updateARCollectionTask(id, 'completed')
      await reload()
      setNotice('Follow-up task completed.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow-up task')
    }
  }

  async function updateOwner(customerId: string, ownerId: string) {
    try {
      await api.setARCollectionOwner(customerId, ownerId || '')
      await reload()
      setNotice('Collection owner updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update collection owner')
    }
  }

  async function openCustomerHistory(customerId: string) {
    setHistoryOpen(true)
    try {
      setActivityHistory(await api.getARCollectionHistory(customerId) as ActivityHistory)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customer communication history')
    }
  }

  async function saveSettings() {
    if (!settings || saving) return
    const days = scheduleInput.split(',').map((value) => Number(value.trim()))
    if (days.some((day) => !Number.isInteger(day) || day < -60 || day > 365)) {
      setError('Reminder days must be whole numbers from -60 to 365.')
      return
    }
    setSaving(true)
    try {
      const saved = await api.updateARSettings({
        remindersEnabled: settings.remindersEnabled,
        creditBlockEnabled: settings.creditBlockEnabled,
        reminderSchedule: [...new Set(days)].map((daysFromDue) => ({ daysFromDue, enabled: true })),
      })
      setSettings(saved)
      await reload()
      setNotice('Accounts receivable settings saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save AR settings')
    } finally {
      setSaving(false)
    }
  }

  async function decideOverride(id: string, decision: 'approve' | 'reject') {
    const note = decision === 'reject' ? window.prompt('Reason for rejection') || '' : ''
    if (decision === 'reject' && note.trim().length < 5) {
      setError('Enter a rejection reason of at least five characters.')
      return
    }
    try {
      await api.decideCreditOverride(id, decision, note)
      await reload()
      setNotice(`Credit override ${decision === 'approve' ? 'approved' : 'rejected'}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decide credit override')
    }
  }

  async function approveServiceBilling(id: string, currentAmount: number) {
    const rawAmount = window.prompt('Approved service-request billing amount', String(currentAmount || ''))
    if (!rawAmount) return
    const amount = Number(rawAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter an approved billing amount greater than zero.')
      return
    }
    try {
      await api.approveServiceRequestBilling(id, amount)
      await reload()
      setNotice('Service request approved for billing.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve service billing')
    }
  }

  async function invoiceServiceRequest(id: string) {
    try {
      const invoice = await api.invoiceServiceRequest(id)
      await reload()
      setNotice(`Invoice ${invoice.id} created from the approved service request.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not invoice service request')
    }
  }

  async function createMilestone() {
    if (!milestoneForm.contractId || !milestoneForm.name.trim() || Number(milestoneForm.amount) <= 0) {
      setError('Choose an active contract, milestone name and positive amount.')
      return
    }
    setSaving(true)
    try {
      await api.createContractMilestone(milestoneForm.contractId, {
        name: milestoneForm.name,
        amount: Number(milestoneForm.amount),
        dueDate: milestoneForm.dueDate || undefined,
      })
      setMilestoneOpen(false)
      setMilestoneForm((form) => ({ ...form, name: '', amount: '', dueDate: '' }))
      await reload()
      setNotice('Contract billing milestone created.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create contract milestone')
    } finally {
      setSaving(false)
    }
  }

  async function invoiceMilestone(id: string) {
    try {
      const invoice = await api.invoiceBillingMilestone(id)
      await reload()
      setNotice(`Invoice ${invoice.id} created for contract milestone.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not invoice contract milestone')
    }
  }

  const notes = activityHistory?.notes || []
  const communications = activityHistory?.communications || []

  return (
    <div>
      <PageHeader
        title="Accounts receivable"
        subtitle="Review aging, coordinate collections, configure payment reminders, and manage credit approvals."
      />

      <section className="crm-pipeline-banner">
        <div className="crm-banner-intro">
          <span className="crm-banner-icon"><CalendarClock size={18} /></span>
          <span><strong>Receivables & collections</strong><small>Work overdue balances from one queue and retain customer promises, follow-ups and communications.</small></span>
        </div>
      </section>

      <div className="stats-grid">
        <StatCard label="Total outstanding" value={formatCurrencyPrecise(aging?.totalOutstanding || 0)} />
        {(aging?.buckets || []).filter((bucket) => bucket.key !== 'not_due').map((bucket) => (
          <StatCard key={bucket.key} label={bucket.label} value={formatCurrencyPrecise(bucket.amount)} meta={`${bucket.invoiceCount} invoices`} />
        ))}
      </div>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="panel-header">
          <h2>AR aging report</h2>
          <label className="form-row"><span>As of</span><input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)} /></label>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Aging bucket</th><th>Balance</th><th>Invoices</th></tr></thead>
            <tbody>{(aging?.buckets || []).map((bucket) => (
              <tr key={bucket.key}><td>{bucket.label}</td><td>{formatCurrencyPrecise(bucket.amount)}</td><td>{bucket.invoiceCount}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <div className="grid-2" style={{ marginBottom: '1rem' }}>
        <section className="panel">
          <div className="panel-header"><h2>Customer-wise outstanding</h2></div>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Customer</th><th>Invoices</th><th>Outstanding</th></tr></thead>
            <tbody>{(aging?.customers || []).map((row) => (
              <tr key={row.id}><td>{row.name}</td><td>{row.invoiceCount}</td><td>{formatCurrencyPrecise(row.amount)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
        <section className="panel">
          <div className="panel-header"><h2>Sales-executive-wise outstanding</h2></div>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Sales executive</th><th>Invoices</th><th>Outstanding</th></tr></thead>
            <tbody>{(aging?.salesExecutives || []).map((row) => (
              <tr key={row.id}><td>{row.name}</td><td>{row.invoiceCount}</td><td>{formatCurrencyPrecise(row.amount)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      </div>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="panel-header"><h2>Collection work queue</h2></div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Invoice / customer</th><th>Balance</th><th>Due</th><th>Promised</th><th>Next follow-up</th><th>Owner</th><th>Work</th></tr></thead>
          <tbody>{collections.invoices.map((invoice) => (
            <tr key={invoice.id}>
              <td><strong>{invoice.invoiceNo}</strong><div className="muted">{invoice.customerName}</div></td>
              <td>{formatCurrencyPrecise(invoice.balanceDue)}</td>
              <td>{formatDate(invoice.dueDate)}</td>
              <td>{invoice.promisedToPayDate ? formatDate(invoice.promisedToPayDate) : '—'}</td>
              <td>{invoice.nextFollowUpAt ? new Date(invoice.nextFollowUpAt).toLocaleString() : '—'}</td>
              <td><select aria-label={`Collection owner for ${invoice.customerName}`} value={invoice.collectionOwnerId || ''} onChange={(event) => void updateOwner(invoice.customerId, event.target.value)}>
                <option value="">Unassigned</option>{collections.owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
              </select></td>
              <td><div className="invoice-actions">
                <button className="btn btn-secondary" type="button" onClick={() => { setSelectedInvoiceId(invoice.id); setNoteOpen(true) }}><MessageSquare size={14} /> Note</button>
                <button className="btn btn-secondary" type="button" onClick={() => { setSelectedInvoiceId(invoice.id); setTaskOpen(true) }}><Plus size={14} /> Task</button>
                <button className="btn btn-secondary" type="button" onClick={() => void openCustomerHistory(invoice.customerId)}>History</button>
              </div></td>
            </tr>
          ))}
          {!collections.invoices.length && <tr><td colSpan={7} className="empty">No invoices are due in the next 30 days or overdue.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <div className="grid-2" style={{ marginBottom: '1rem' }}>
        <section className="panel">
          <div className="panel-header"><h2>Follow-up tasks</h2></div>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Task</th><th>Customer / invoice</th><th>Due</th><th>Owner</th><th /></tr></thead>
            <tbody>{openTasks.map((task) => (
              <tr key={task.id}>
                <td>{task.title}</td><td>{task.customerName}{task.invoiceNo ? ` · ${task.invoiceNo}` : ''}</td>
                <td>{new Date(task.dueAt).toLocaleString()}</td><td>{task.ownerName || 'Unassigned'}</td>
                <td><button className="btn btn-secondary" type="button" onClick={() => void updateTaskStatus(task.id)}><CircleCheck size={14} /> Complete</button></td>
              </tr>
            ))}
            {!openTasks.length && <tr><td colSpan={5} className="empty">No open follow-up tasks.</td></tr>}</tbody>
          </table></div>
        </section>

        <section className="panel">
          <div className="panel-header"><h2><Settings size={17} /> Automation & credit controls</h2></div>
          {settings && <div className="stack">
            <label className="form-row"><span>Automatic email reminders</span><input type="checkbox" checked={settings.remindersEnabled} onChange={(event) => setSettings({ ...settings, remindersEnabled: event.target.checked })} /></label>
            <label className="form-row"><span>Block sales when credit limit is exceeded</span><input type="checkbox" checked={settings.creditBlockEnabled} onChange={(event) => setSettings({ ...settings, creditBlockEnabled: event.target.checked })} /></label>
            <label className="form-row"><span>Reminder days from due date</span><input value={scheduleInput} onChange={(event) => setScheduleInput(event.target.value)} placeholder="-3, 0, 7, 30" /><small>Comma-separated integers: negative means before due; positive means overdue. Requires SMTP configuration.</small></label>
            <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void saveSettings()}>{saving ? 'Saving…' : 'Save AR settings'}</button>
            <p className="muted">Reminders are opt-in, sent by email only, and stop once the invoice is fully paid.</p>
            <h3>Reminder history</h3>
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Invoice / customer</th><th>Schedule date</th><th>Recipient</th><th>Status</th></tr></thead>
              <tbody>{reminderHistory.slice(0, 8).map((row, index) => (
                <tr key={String(row.id || index)}><td>{String(row.invoiceNo)} · {String(row.customerName)}</td><td>{formatDate(String(row.scheduledFor || ''))}</td><td>{String(row.recipient || '—')}</td><td><StatusBadge value={String(row.status || 'pending')} /></td></tr>
              ))}
              {!reminderHistory.length && <tr><td colSpan={4} className="empty">No automatic reminder attempts recorded.</td></tr>}</tbody>
            </table></div>
          </div>}
        </section>
      </div>

      <section className="panel" style={{ marginBottom: '1rem' }}>
        <div className="panel-header">
          <h2>Service-request and contract billing</h2>
          <button className="btn btn-secondary" type="button" onClick={() => setMilestoneOpen(true)} disabled={!contracts.some((contract) => contract.status === 'active')}><Plus size={14} /> Add contract milestone</button>
        </div>
        <div className="grid-2">
          <div>
            <h3>Resolved service requests</h3>
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Request / customer</th><th>Amount</th><th>Billing</th><th /></tr></thead>
              <tbody>{serviceRequests.map((row) => (
                <tr key={String(row.id)}>
                  <td>{String(row.requestNo)} · {String(row.customerName)}<div className="muted">{String(row.subject)}</div></td>
                  <td>{Number(row.billingAmount) > 0 ? formatCurrencyPrecise(Number(row.billingAmount)) : '—'}</td>
                  <td>{row.billingApproved ? <StatusBadge value="approved" /> : <StatusBadge value="pending_approval" />}</td>
                  <td>{row.billingApproved
                    ? <button className="btn btn-primary" type="button" onClick={() => void invoiceServiceRequest(String(row.id))}>Create invoice</button>
                    : canApproveCredit
                      ? <button className="btn btn-secondary" type="button" onClick={() => void approveServiceBilling(String(row.id), Number(row.billingAmount))}>Approve billing</button>
                      : 'Awaiting approval'}</td>
                </tr>
              ))}
              {!serviceRequests.length && <tr><td colSpan={4} className="empty">No resolved service requests awaiting billing.</td></tr>}</tbody>
            </table></div>
          </div>
          <div>
            <h3>Contract milestones</h3>
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Contract / milestone</th><th>Customer</th><th>Amount</th><th>Due</th><th /></tr></thead>
              <tbody>{milestones.map((row) => (
                <tr key={String(row.id)}>
                  <td>{String(row.contractNo)} · {String(row.milestoneName)}</td><td>{String(row.customerName)}</td>
                  <td>{formatCurrencyPrecise(Number(row.amount))}</td><td>{row.dueDate ? formatDate(String(row.dueDate)) : '—'}</td>
                  <td><button className="btn btn-primary" type="button" onClick={() => void invoiceMilestone(String(row.id))}>Create invoice</button></td>
                </tr>
              ))}
              {!milestones.length && <tr><td colSpan={5} className="empty">No pending contract milestones.</td></tr>}</tbody>
            </table></div>
          </div>
        </div>
      </section>

      {canApproveCredit && <section className="panel">
        <div className="panel-header"><h2><UserRound size={17} /> Credit override approvals</h2></div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Customer / order</th><th>Requester</th><th>Exposure / limit</th><th>Reason</th><th>Status / action</th></tr></thead>
          <tbody>{overrideRequests.map((row, index) => (
            <tr key={String(row.id || index)}>
              <td>{String(row.customerName)} · {String(row.orderNo)}</td><td>{String(row.requestedBy)}</td>
              <td>{formatCurrencyPrecise(Number(row.requestedExposure))} / {formatCurrencyPrecise(Number(row.creditLimit))}</td>
              <td>{String(row.reason)}</td>
              <td>{row.status === 'pending' ? <div className="invoice-actions">
                <button className="btn btn-primary" type="button" onClick={() => void decideOverride(String(row.id), 'approve')}>Approve</button>
                <button className="btn btn-secondary" type="button" onClick={() => void decideOverride(String(row.id), 'reject')}>Reject</button>
              </div> : <StatusBadge value={String(row.status)} />}</td>
            </tr>
          ))}
          {!overrideRequests.length && <tr><td colSpan={5} className="empty">No credit override requests.</td></tr>}</tbody>
        </table></div>
      </section>}

      <Modal title={`Log collection interaction${selectedInvoice ? ` · ${selectedInvoice.invoiceNo}` : ''}`} open={noteOpen} onClose={() => setNoteOpen(false)} footer={<><button className="btn btn-secondary" type="button" onClick={() => setNoteOpen(false)}>Cancel</button><button className="btn btn-primary" type="button" disabled={saving || !noteForm.note.trim()} onClick={() => void saveNote()}>{saving ? 'Saving…' : 'Save note'}</button></>}>
        <div className="form-grid">
          <div className="form-row"><label>Collection note</label><textarea rows={4} value={noteForm.note} onChange={(event) => setNoteForm({ ...noteForm, note: event.target.value })} /></div>
          <div className="form-row"><label>Promised-to-pay date</label><input type="date" value={noteForm.promisedToPayDate} onChange={(event) => setNoteForm({ ...noteForm, promisedToPayDate: event.target.value })} /></div>
          <div className="form-row"><label>Next follow-up</label><input type="datetime-local" value={noteForm.nextFollowUpAt} onChange={(event) => setNoteForm({ ...noteForm, nextFollowUpAt: event.target.value })} /></div>
          <div className="form-row"><label>Owner</label><select value={noteForm.ownerId || selectedInvoice?.collectionOwnerId || ''} onChange={(event) => setNoteForm({ ...noteForm, ownerId: event.target.value })}><option value="">Use current owner</option>{collections.owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select></div>
        </div>
      </Modal>

      <Modal title="Create contract billing milestone" open={milestoneOpen} onClose={() => setMilestoneOpen(false)} footer={<><button className="btn btn-secondary" type="button" onClick={() => setMilestoneOpen(false)}>Cancel</button><button className="btn btn-primary" type="button" disabled={saving} onClick={() => void createMilestone()}>{saving ? 'Saving…' : 'Create milestone'}</button></>}>
        <div className="form-grid">
          <div className="form-row"><label>Active contract</label><select value={milestoneForm.contractId} onChange={(event) => setMilestoneForm({ ...milestoneForm, contractId: event.target.value })}>{contracts.filter((contract) => contract.status === 'active').map((contract) => <option key={contract.id} value={contract.id}>{contract.contractNo} · {contract.customerName} · {contract.name}</option>)}</select></div>
          <div className="form-row"><label>Milestone</label><input value={milestoneForm.name} onChange={(event) => setMilestoneForm({ ...milestoneForm, name: event.target.value })} placeholder="Implementation phase 1" /></div>
          <div className="form-row"><label>Amount</label><input type="number" min="0.01" step="0.01" value={milestoneForm.amount} onChange={(event) => setMilestoneForm({ ...milestoneForm, amount: event.target.value })} /></div>
          <div className="form-row"><label>Due date</label><input type="date" value={milestoneForm.dueDate} onChange={(event) => setMilestoneForm({ ...milestoneForm, dueDate: event.target.value })} /></div>
        </div>
      </Modal>

      <Modal title={`New collection follow-up${selectedInvoice ? ` · ${selectedInvoice.invoiceNo}` : ''}`} open={taskOpen} onClose={() => setTaskOpen(false)} footer={<><button className="btn btn-secondary" type="button" onClick={() => setTaskOpen(false)}>Cancel</button><button className="btn btn-primary" type="button" disabled={saving || !taskForm.title.trim() || !taskForm.dueAt} onClick={() => void saveTask()}>{saving ? 'Saving…' : 'Create task'}</button></>}>
        <div className="form-grid">
          <div className="form-row"><label>Task</label><input value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} placeholder="Call customer about overdue balance" /></div>
          <div className="form-row"><label>Due date and time</label><input type="datetime-local" value={taskForm.dueAt} onChange={(event) => setTaskForm({ ...taskForm, dueAt: event.target.value })} /></div>
          <div className="form-row"><label>Owner</label><select value={taskForm.ownerId || selectedInvoice?.collectionOwnerId || ''} onChange={(event) => setTaskForm({ ...taskForm, ownerId: event.target.value })}><option value="">Assign to me</option>{collections.owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select></div>
        </div>
      </Modal>

      <Modal title="Customer collection & communication history" open={historyOpen} onClose={() => setHistoryOpen(false)}>
        <div className="stack">
          <h3>Collection notes</h3>
          <div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>Note</th><th>Promise</th><th>Next follow-up</th><th>Owner</th></tr></thead>
            <tbody>{notes.map((row, index) => <tr key={String(row.id || index)}><td>{new Date(String(row.created_at)).toLocaleString()}</td><td>{String(row.note)}</td><td>{row.promised_to_pay_date ? formatDate(String(row.promised_to_pay_date)) : '—'}</td><td>{row.next_follow_up_at ? new Date(String(row.next_follow_up_at)).toLocaleString() : '—'}</td><td>{String(row.owner_name || '—')}</td></tr>)}
              {!notes.length && <tr><td colSpan={5} className="empty">No collection notes recorded.</td></tr>}</tbody>
          </table></div>
          <h3>Email communication history</h3>
          <div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>Invoice</th><th>To</th><th>Subject</th><th>Status</th></tr></thead>
            <tbody>{communications.map((row, index) => <tr key={String(row.id || index)}><td>{new Date(String(row.created_at)).toLocaleString()}</td><td>{String(row.invoice_no)}</td><td>{String(row.to_email || '—')}</td><td>{String(row.subject || '—')}</td><td><StatusBadge value={String(row.status || 'unknown')} /></td></tr>)}
              {!communications.length && <tr><td colSpan={5} className="empty">No customer emails recorded.</td></tr>}</tbody>
          </table></div>
        </div>
      </Modal>
    </div>
  )
}
