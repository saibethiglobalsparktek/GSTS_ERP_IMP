import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, UsersRound } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Modal } from '../components/ui/Modal'
import { SelectMenu } from '../components/ui/SelectMenu'
import { api } from '../api/client'
import type { Lead, LeadHistory } from '../types'
import { formatIndiaDateTime, indiaDateTimeInputValue, indiaInputToUtcDateTime, isIndiaDateTimePast } from '../utils/format'
import { useToastMessage } from '../components/ui/ToastProvider'
import { useAgentCreateRequest } from '../hooks/useAgentCreateRequest'

const emptyForm = { name: '', company: '', email: '', phone: '', source: '', followUpAt: '' }
const statuses: Lead['status'][] = ['new', 'contacted', 'qualified', 'unqualified', 'won', 'lost']
const leadSources = ['Website inquiry', 'Partner referral', 'Industry event', 'LinkedIn', 'Inbound call']

export function Leads() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [executives, setExecutives] = useState<{ id: string; name: string }[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [ownerFilter, setOwnerFilter] = useState('all')
  const [selected, setSelected] = useState<Lead | null>(null)
  const [history, setHistory] = useState<LeadHistory | null>(null)
  const [open, setOpen] = useState(false)
  useAgentCreateRequest('leads', startCreate)
  const [editing, setEditing] = useState<Lead | null>(null)
  const [form, setForm] = useState(emptyForm)
  const setError = useToastMessage('error')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)

  async function load() {
    try {
      const [rows, users] = await Promise.all([api.getLeads(), api.getSalesExecutives()])
      setLeads(rows); setExecutives(users)
      setSelected(selected ? rows.find((row) => row.id === selected.id) || rows[0] || null : rows[0] || null)
    } finally { setLoading(false) }
  }
  useEffect(() => { void load().catch((e) => setError(e.message)) }, [])
  useEffect(() => {
    if (!selected) { setHistory(null); return }
    api.getLeadHistory(selected.id).then(setHistory).catch((e) => setError(e.message))
  }, [selected?.id])

  async function refreshHistory(id: string) {
    try { setHistory(await api.getLeadHistory(id)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load lead activity') }
  }

  const filtered = useMemo(() => leads.filter((lead) => {
    const q = search.toLowerCase()
    return (!q || [lead.leadNo, lead.name, lead.company || '', lead.email || '', lead.phone || '', lead.source || ''].some((v) => v.toLowerCase().includes(q)))
      && (statusFilter === 'all' || lead.status === statusFilter)
      && (ownerFilter === 'all' || (ownerFilter === 'unassigned' ? !lead.assignedTo : lead.assignedTo === ownerFilter))
  }), [leads, search, statusFilter, ownerFilter])

  function startCreate() { setEditing(null); setForm(emptyForm); setError(''); setOpen(true) }
  function startEdit(lead: Lead) {
    setEditing(lead); setForm({ name: lead.name, company: lead.company || '', email: lead.email || '', phone: lead.phone || '', source: lead.source || '', followUpAt: lead.followUpAt ? indiaDateTimeInputValue(lead.followUpAt) : '' }); setError(''); setOpen(true)
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const body = { ...form, followUpAt: indiaInputToUtcDateTime(form.followUpAt) }
      const result = editing ? await api.updateLead(editing.id, body) : await api.createLead(body)
      await load(); setSelected(result); setOpen(false)
      if (editing) await refreshHistory(result.id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save lead') }
    finally { setBusy(false) }
  }
  async function assign(id: string, userId: string) {
    try { const updated = await api.assignLead(id, userId || null); setLeads((rows) => rows.map((l) => l.id === id ? updated : l)); setSelected(updated); await refreshHistory(id) }
    catch (e) { setError(e instanceof Error ? e.message : 'Assignment failed') }
  }
  async function updateStatus(id: string, status: Lead['status']) {
    try { const updated = await api.updateLead(id, { status }); setLeads((rows) => rows.map((l) => l.id === id ? updated : l)); setSelected(updated); await refreshHistory(id) }
    catch (e) { setError(e instanceof Error ? e.message : 'Status update failed') }
  }
  async function remove(lead: Lead) {
    if (!window.confirm(`Delete ${lead.name}?`)) return
    try { await api.deleteLead(lead.id); const remaining = leads.filter((l) => l.id !== lead.id); setLeads(remaining); setSelected(remaining[0] || null) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete lead') }
  }


  return <div>
    <PageHeader title="Lead management" subtitle="Capture prospects, track follow-ups, and assign sales ownership." actions={<button className="btn btn-primary" onClick={startCreate}>Add lead</button>} />
    <section className="crm-pipeline-banner" aria-label="CRM lead pipeline">
      <div className="crm-banner-intro"><span className="crm-banner-icon"><UsersRound size={18} /></span><span><strong>CRM · Customer relationships</strong><small>Move prospects forward with clear ownership and timely follow-ups.</small></span></div>
      <div className="crm-pipeline" aria-label="Lead stages: New, Contacted, Qualified, Won or Lost">
        <span>New</span><ArrowRight size={14} /><span>Contacted</span><ArrowRight size={14} /><span>Qualified</span><ArrowRight size={14} /><span className="crm-outcomes">Won / Lost</span>
      </div>
    </section>
      <div className="stats-grid lead-stat-grid">
      <StatCard label="Total leads" value={leads.length} />
      <StatCard label="Open leads" value={leads.filter((l) => !['won', 'lost'].includes(l.status)).length} />
      <StatCard label="Unassigned" value={leads.filter((l) => !l.assignedTo).length} />
      <StatCard label="Pending follow-ups" value={leads.filter((l) => l.followUpAt && isIndiaDateTimePast(l.followUpAt) && !['won', 'lost'].includes(l.status)).length} />
    </div>
    <div className="grid-2 lead-workspace">
      <section className="panel">
        <div className="toolbar lead-toolbar">
          <input aria-label="Search leads" placeholder="Search leads" value={search} onChange={(e) => setSearch(e.target.value)} />
          <SelectMenu label="Filter by status" value={statusFilter} onChange={setStatusFilter} options={[{ value: 'all', label: 'All statuses' }, ...statuses.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))]} />
          <SelectMenu label="Filter by owner" value={ownerFilter} onChange={setOwnerFilter} menuWidth={240} options={[{ value: 'all', label: 'All owners' }, { value: 'unassigned', label: 'Unassigned' }, ...executives.map((u) => ({ value: u.id, label: u.name }))]} />
        </div>
        <div className="table-wrap"><table className="data"><thead><tr><th>Lead</th><th>Status</th><th>Follow-up</th><th>Sales executive</th></tr></thead><tbody>
          {filtered.map((lead) => <tr key={lead.id} onClick={() => setSelected(lead)} style={{ cursor: 'pointer', background: selected?.id === lead.id ? 'rgba(216,239,233,0.45)' : undefined }}>
            <td><strong>{lead.name}</strong><div className="muted">{lead.leadNo}{lead.company ? ` · ${lead.company}` : ''}</div></td>
            <td><SelectMenu compact wide label={`Status for ${lead.name}`} value={lead.status} onChange={(value) => void updateStatus(lead.id, value as Lead['status'])} options={statuses.map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} /></td>
            <td>{lead.followUpAt ? formatIndiaDateTime(lead.followUpAt) : '—'}</td>
            <td><SelectMenu compact label={`Assign ${lead.name}`} value={lead.assignedTo || ''} onChange={(value) => void assign(lead.id, value)} menuWidth={240} options={[{ value: '', label: 'Unassigned' }, ...executives.map((u) => ({ value: u.id, label: u.name }))]} /></td>
          </tr>)}
          {!filtered.length && <tr><td colSpan={4} className="empty">{loading ? 'Loading leads…' : leads.length ? 'No leads match these filters.' : 'No leads yet. Add your first lead to start the CRM pipeline.'}</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel">
        <div className="panel-header"><h2>{selected?.name || 'Lead details'}</h2>{selected && <div className="toolbar"><button className="btn btn-secondary" onClick={() => startEdit(selected)}>Edit</button><button className="btn btn-secondary" onClick={() => void remove(selected)}>Delete</button></div>}</div>
        {selected ? <><div className="lead-profile-intro"><span className="lead-avatar">{selected.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><div><strong>{selected.name}</strong><span>{selected.leadNo} · {selected.company || 'Individual prospect'}</span></div></div><div className="lead-contact-grid"><div><small>Email</small><span>{selected.email || 'Not provided'}</span></div><div><small>Phone</small><span>{selected.phone || 'Not provided'}</span></div><div><small>Source</small><span>{selected.source || 'Not provided'}</span></div><div><small>Follow-up (IST)</small><span>{selected.followUpAt ? formatIndiaDateTime(selected.followUpAt) : 'Not scheduled'}</span></div></div>
          <h3>Assignment history</h3>{history?.assignments.length ? <ul className="list-plain">{history.assignments.map((h, i) => <li key={i}><span>{h.action}: {h.assignedToName || 'Unassigned'}</span><small>{h.assignedByName} · {formatIndiaDateTime(h.createdAt)}</small></li>)}</ul> : <p className="muted">No assignment changes yet.</p>}
          <h3>Recent activity</h3>{history?.activities.slice(0, 8).map((a, i) => <p key={i} className="muted">{a.details} · {a.userName} · {formatIndiaDateTime(a.createdAt)}</p>)}
        </> : <p className="muted">Select a lead to see details and history.</p>}
      </section>
    </div>
    <Modal title={editing ? 'Edit lead' : 'Add lead'} description="Capture prospect details and set the next follow-up." open={open} onClose={() => setOpen(false)}>
      <form className="form-grid" onSubmit={(e) => void save(e)}>
        <label className="form-row"><span>Name *</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="form-row"><span>Company</span><input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></label>
        <label className="form-row"><span>Email</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="form-row"><span>Phone</span><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
        <label className="form-row"><span>Lead source</span><input list="lead-source-options" placeholder="Choose or enter a source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /><datalist id="lead-source-options">{leadSources.map((source) => <option key={source} value={source} />)}</datalist></label>
        <label className="form-row"><span>Follow-up</span><input type="datetime-local" value={form.followUpAt} onChange={(e) => setForm({ ...form, followUpAt: e.target.value })} /></label>
        <div className="modal-actions"><button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save lead'}</button></div>
      </form>
    </Modal>
  </div>
}
