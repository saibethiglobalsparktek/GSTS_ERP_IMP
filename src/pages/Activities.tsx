import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, MessageSquarePlus, Plus, UsersRound } from 'lucide-react'
import { api } from '../api/client'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { formatIndiaDateTime, indiaDateTimeInputValue, indiaInputToUtcDateTime } from '../utils/format'
import type { Customer, CustomerActivity, CustomerActivityHistory } from '../types'
import { useToastMessage } from '../components/ui/ToastProvider'

type ActivityForm = { customerId: string; activityType: CustomerActivity['activityType']; subject: string; scheduledAt: string; status: CustomerActivity['status']; notes: string }
const emptyForm = (customerId = ''): ActivityForm => ({ customerId, activityType: 'follow_up', subject: '', scheduledAt: '', status: 'scheduled', notes: '' })
const types: CustomerActivity['activityType'][] = ['task', 'follow_up', 'call', 'meeting', 'note']
const statuses: CustomerActivity['status'][] = ['scheduled', 'completed', 'cancelled']
const label = (value: string) => value.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase())

export function Activities() {
  const [rows, setRows] = useState<CustomerActivity[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [history, setHistory] = useState<CustomerActivityHistory[]>([])
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CustomerActivity | null>(null)
  const [form, setForm] = useState<ActivityForm>(emptyForm())
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const setError = useToastMessage('error')
  const selected = rows.find((row) => row.id === selectedId) ?? null

  async function load() {
    const [activities, customerRows] = await Promise.all([api.getActivities(), api.getCustomers()])
    setRows(activities)
    setCustomers(customerRows)
    setSelectedId((current) => current && activities.some((row) => row.id === current) ? current : activities[0]?.id ?? null)
  }

  async function loadHistory(id: string) {
    try { setHistory(await api.getActivityHistory(id)) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load activity history') }
  }

  useEffect(() => { void load().catch((err) => setError(err instanceof Error ? err.message : 'Could not load activities')) }, [])
  useEffect(() => { if (selectedId) void loadHistory(selectedId); else setHistory([]) }, [selectedId])

  const filtered = useMemo(() => rows.filter((row) => {
    const q = query.trim().toLowerCase()
    return (!q || `${row.subject} ${row.customerName} ${row.activityType} ${row.notes || ''}`.toLowerCase().includes(q))
      && (statusFilter === 'all' || row.status === statusFilter)
  }), [rows, query, statusFilter])

  function startCreate() {
    setEditing(null)
    setForm(emptyForm(customers.find((customer) => customer.status === 'active')?.id ?? customers[0]?.id ?? ''))
    setOpen(true)
    setError(null)
  }

  function startEdit(activity: CustomerActivity) {
    setEditing(activity)
    setForm({ customerId: activity.customerId, activityType: activity.activityType, subject: activity.subject, scheduledAt: indiaDateTimeInputValue(activity.scheduledAt), status: activity.status, notes: activity.notes || '' })
    setOpen(true)
    setError(null)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const payload = { ...form, scheduledAt: indiaInputToUtcDateTime(form.scheduledAt) || '' }
      const saved = editing ? await api.updateActivity(editing.id, payload) : await api.createActivity(payload)
      setRows((current) => editing ? current.map((row) => row.id === saved.id ? saved : row) : [saved, ...current])
      setSelectedId(saved.id)
      setOpen(false)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save activity') }
    finally { setSaving(false) }
  }

  async function changeStatus(status: CustomerActivity['status']) {
    if (!selected) return
    try {
      const updated = await api.updateActivity(selected.id, { status })
      setRows((current) => current.map((row) => row.id === updated.id ? updated : row))
      await loadHistory(updated.id)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update activity status') }
  }

  async function addComment(event: FormEvent) {
    event.preventDefault()
    if (!selected || !comment.trim()) return
    try {
      await api.addActivityComment(selected.id, comment.trim())
      setComment('')
      await loadHistory(selected.id)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add comment') }
  }

  const active = rows.filter((row) => row.status === 'scheduled').length
  const completed = rows.filter((row) => row.status === 'completed').length
  const callsAndMeetings = rows.filter((row) => ['call', 'meeting'].includes(row.activityType)).length

  return <div>
    <PageHeader title="Activity management" subtitle="Schedule and track customer follow-ups, calls, meetings, and notes." actions={<button className="btn btn-primary" type="button" onClick={startCreate}><Plus size={16} /> Add activity</button>} />
    <div className="stats-grid"><StatCard label="Activities" value={rows.length} /><StatCard label="Scheduled" value={active} /><StatCard label="Completed" value={completed} /><StatCard label="Calls & meetings" value={callsAndMeetings} /></div>
    <div className="grid-2 crm-record-layout">
      <section className="panel">
        <div className="toolbar crm-list-toolbar"><input aria-label="Search activities" placeholder="Search activities or customers" value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label="Filter activities by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></div>
        <div className="table-wrap"><table className="data"><thead><tr><th>Activity</th><th>Customer</th><th>Date & time</th><th>Status</th></tr></thead><tbody>
          {filtered.map((activity) => <tr key={activity.id} onClick={() => setSelectedId(activity.id)} className={selectedId === activity.id ? 'crm-selected-row' : ''}>
            <td><strong>{activity.subject}</strong><div className="muted">{label(activity.activityType)}</div></td><td>{activity.customerName}</td><td>{formatIndiaDateTime(activity.scheduledAt)}</td><td><span className={`badge ${activity.status === 'completed' ? 'ok' : activity.status === 'cancelled' ? 'neutral' : 'info'}`}>{label(activity.status)}</span></td>
          </tr>)}
          {!filtered.length && <tr><td className="empty" colSpan={4}>{rows.length ? 'No activities match your search or filter.' : 'No activities yet. Add a follow-up, call, meeting, task, or note.'}</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel crm-record-detail">
        {selected ? <>
          <div className="panel-header"><div><small className="muted">{label(selected.activityType)} · {selected.customerName}</small><h2>{selected.subject}</h2></div><button className="btn btn-secondary" type="button" onClick={() => startEdit(selected)}>Edit</button></div>
          <div className="crm-detail-grid"><div><small>Date & time</small><strong><CalendarClock size={15} /> {formatIndiaDateTime(selected.scheduledAt)}</strong></div><div><small>Status</small><select value={selected.status} aria-label="Activity status" onChange={(event) => void changeStatus(event.target.value as CustomerActivity['status'])}>{statuses.map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></div><div><small>Created by</small><strong><UsersRound size={15} /> {selected.createdByName}</strong></div></div>
          <div className="crm-notes-block"><h3>Notes</h3><p>{selected.notes || 'No notes have been added.'}</p></div>
          <div className="crm-history-block"><h3>Activity history</h3>{history.length ? <ul className="list-plain">{history.map((event) => <li key={event.id}><div><strong>{event.eventType === 'comment' ? 'Comment' : label(event.eventType)}</strong><div>{event.details}</div></div><small>{event.actorName} · {formatIndiaDateTime(event.createdAt)}</small></li>)}</ul> : <p className="muted">No history recorded yet.</p>}</div>
          <form className="crm-comment-form" onSubmit={(event) => void addComment(event)}><input aria-label="Add a comment" placeholder="Add a note or comment to the history" value={comment} onChange={(event) => setComment(event.target.value)} /><button className="btn btn-secondary" type="submit" disabled={!comment.trim()}><MessageSquarePlus size={15} /> Add comment</button></form>
        </> : <div className="empty">Select an activity to view details and history.</div>}
      </section>
    </div>
    <Modal title={editing ? 'Edit activity' : 'Add activity'} description="Record a customer interaction or schedule the next follow-up." open={open} onClose={() => setOpen(false)}>
      <form className="form-grid" onSubmit={(event) => void save(event)}>
        <label className="form-row"><span>Customer *</span><select required value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
        <label className="form-row"><span>Activity type *</span><select value={form.activityType} onChange={(event) => setForm({ ...form, activityType: event.target.value as ActivityForm['activityType'] })}>{types.map((type) => <option key={type} value={type}>{label(type)}</option>)}</select></label>
        <label className="form-row"><span>Subject *</span><input required maxLength={200} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="e.g. Discuss renewal proposal" /></label>
        <label className="form-row"><span>Date and time *</span><input required type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} /></label>
        <label className="form-row"><span>Status</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ActivityForm['status'] })}>{statuses.map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></label>
        <label className="form-row"><span>Notes</span><textarea rows={4} maxLength={4000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Call summary, meeting notes, or next steps" /></label>
        <div className="modal-actions"><button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" type="submit" disabled={saving || !customers.length}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save activity'}</button></div>
        {!customers.length && <p className="muted">Add a customer before creating an activity.</p>}
      </form>
    </Modal>
  </div>
}
