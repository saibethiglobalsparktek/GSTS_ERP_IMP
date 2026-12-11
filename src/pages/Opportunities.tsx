import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BadgeDollarSign, CalendarDays, Plus, TrendingUp } from 'lucide-react'
import { api } from '../api/client'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { formatCurrency, formatDate } from '../utils/format'
import type { Customer, Opportunity } from '../types'
import { useToastMessage } from '../components/ui/ToastProvider'

type OpportunityForm = { customerId: string; name: string; estimatedValue: string; expectedCloseDate: string; stage: Opportunity['stage']; notes: string }
const emptyForm = (customerId = ''): OpportunityForm => ({ customerId, name: '', estimatedValue: '0', expectedCloseDate: '', stage: 'qualification', notes: '' })
const stages: Opportunity['stage'][] = ['qualification', 'needs_analysis', 'proposal', 'negotiation', 'won', 'lost']
const label = (value: string) => value.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase())

export function Opportunities() {
  const [rows, setRows] = useState<Opportunity[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [stageFilter, setStageFilter] = useState('all')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Opportunity | null>(null)
  const [form, setForm] = useState<OpportunityForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const setError = useToastMessage('error')
  const selected = rows.find((row) => row.id === selectedId) ?? null

  async function load() {
    const [opportunities, customerRows] = await Promise.all([api.getOpportunities(), api.getCustomers()])
    setRows(opportunities)
    setCustomers(customerRows)
    setSelectedId((current) => current && opportunities.some((row) => row.id === current) ? current : opportunities[0]?.id ?? null)
  }

  useEffect(() => { void load().catch((err) => setError(err instanceof Error ? err.message : 'Could not load opportunities')) }, [])

  const filtered = useMemo(() => rows.filter((row) => {
    const q = query.trim().toLowerCase()
    return (!q || `${row.opportunityNo} ${row.name} ${row.customerName}`.toLowerCase().includes(q))
      && (stageFilter === 'all' || row.stage === stageFilter)
  }), [rows, query, stageFilter])

  function startCreate() {
    setEditing(null)
    setForm(emptyForm(customers.find((customer) => customer.status === 'active')?.id ?? customers[0]?.id ?? ''))
    setOpen(true)
    setError(null)
  }

  function startEdit(opportunity: Opportunity) {
    setEditing(opportunity)
    setForm({ customerId: opportunity.customerId, name: opportunity.name, estimatedValue: String(opportunity.estimatedValue), expectedCloseDate: opportunity.expectedCloseDate?.slice(0,10) || '', stage: opportunity.stage, notes: opportunity.notes || '' })
    setOpen(true)
    setError(null)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const payload = { ...form, estimatedValue: Number(form.estimatedValue), expectedCloseDate: form.expectedCloseDate || null }
      const saved = editing ? await api.updateOpportunity(editing.id, payload) : await api.createOpportunity(payload)
      setRows((current) => editing ? current.map((row) => row.id === saved.id ? saved : row) : [saved, ...current])
      setSelectedId(saved.id)
      setOpen(false)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save opportunity') }
    finally { setSaving(false) }
  }

  async function updateStage(stage: Opportunity['stage']) {
    if (!selected) return
    try {
      const updated = await api.updateOpportunity(selected.id, { stage })
      setRows((current) => current.map((row) => row.id === updated.id ? updated : row))
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update opportunity stage') }
  }

  const openRows = rows.filter((row) => !['won','lost'].includes(row.stage))
  const wonRows = rows.filter((row) => row.stage === 'won')
  const weightedPipeline = openRows.reduce((total, row) => total + row.estimatedValue, 0)

  return <div>
    <PageHeader title="Opportunity management" subtitle="Track potential deals, estimated revenue, close dates, and sales progress." actions={<button className="btn btn-primary" type="button" onClick={startCreate}><Plus size={16} /> Create opportunity</button>} />
    <div className="stats-grid"><StatCard label="Open opportunities" value={openRows.length} /><StatCard label="Pipeline value" value={formatCurrency(weightedPipeline)} meta="Estimated value of open deals" /><StatCard label="Won value" value={formatCurrency(wonRows.reduce((sum, row) => sum + row.estimatedValue, 0))} /><StatCard label="Closing this month" value={openRows.filter((row) => row.expectedCloseDate?.slice(0,7) === new Date().toISOString().slice(0,7)).length} /></div>
    <div className="grid-2 crm-record-layout">
      <section className="panel">
        <div className="toolbar crm-list-toolbar"><input aria-label="Search opportunities" placeholder="Search opportunities or customers" value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label="Filter opportunities by stage" value={stageFilter} onChange={(event) => setStageFilter(event.target.value)}><option value="all">All stages</option>{stages.map((stage) => <option key={stage} value={stage}>{label(stage)}</option>)}</select></div>
        <div className="table-wrap"><table className="data"><thead><tr><th>Opportunity</th><th>Customer</th><th>Value</th><th>Stage</th><th>Expected close</th></tr></thead><tbody>
          {filtered.map((opportunity) => <tr key={opportunity.id} onClick={() => setSelectedId(opportunity.id)} className={selectedId === opportunity.id ? 'crm-selected-row' : ''}>
            <td><strong>{opportunity.name}</strong><div className="muted mono">{opportunity.opportunityNo}</div></td><td>{opportunity.customerName}</td><td>{formatCurrency(opportunity.estimatedValue)}</td><td><span className={`badge ${opportunity.stage === 'won' ? 'ok' : opportunity.stage === 'lost' ? 'neutral' : 'info'}`}>{label(opportunity.stage)}</span></td><td>{opportunity.expectedCloseDate ? formatDate(opportunity.expectedCloseDate) : '—'}</td>
          </tr>)}
          {!filtered.length && <tr><td className="empty" colSpan={5}>{rows.length ? 'No opportunities match your search or filter.' : 'No opportunities yet. Create one to start tracking a potential deal.'}</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel crm-record-detail">
        {selected ? <>
          <div className="panel-header"><div><small className="muted">{selected.opportunityNo} · {selected.customerName}</small><h2>{selected.name}</h2></div><button className="btn btn-secondary" type="button" onClick={() => startEdit(selected)}>Edit</button></div>
          <div className="crm-detail-grid"><div><small>Estimated deal value</small><strong><BadgeDollarSign size={15} /> {formatCurrency(selected.estimatedValue)}</strong></div><div><small>Expected close date</small><strong><CalendarDays size={15} /> {selected.expectedCloseDate ? formatDate(selected.expectedCloseDate) : 'Not set'}</strong></div><div><small>Stage</small><select aria-label="Opportunity stage" value={selected.stage} onChange={(event) => void updateStage(event.target.value as Opportunity['stage'])}>{stages.map((stage) => <option key={stage} value={stage}>{label(stage)}</option>)}</select></div></div>
          <div className="crm-stage-actions"><button className="btn btn-secondary" type="button" onClick={() => void updateStage('won')} disabled={selected.stage === 'won'}><TrendingUp size={15} /> Mark won</button><button className="btn btn-secondary" type="button" onClick={() => void updateStage('lost')} disabled={selected.stage === 'lost'}>Mark lost</button></div>
          <div className="crm-notes-block"><h3>Opportunity notes</h3><p>{selected.notes || 'No notes have been added.'}</p></div>
        </> : <div className="empty">Select an opportunity to review its details.</div>}
      </section>
    </div>
    <Modal title={editing ? 'Edit opportunity' : 'Create opportunity'} description="Record a potential deal and expected revenue." open={open} onClose={() => setOpen(false)}>
      <form className="form-grid" onSubmit={(event) => void save(event)}>
        <label className="form-row"><span>Opportunity name *</span><input required maxLength={200} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Regional controller upgrade" /></label>
        <label className="form-row"><span>Customer *</span><select required value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
        <label className="form-row"><span>Estimated deal value *</span><input required type="number" min="0" step="0.01" value={form.estimatedValue} onChange={(event) => setForm({ ...form, estimatedValue: event.target.value })} /></label>
        <label className="form-row"><span>Expected closing date</span><input type="date" value={form.expectedCloseDate} onChange={(event) => setForm({ ...form, expectedCloseDate: event.target.value })} /></label>
        <label className="form-row"><span>Stage</span><select value={form.stage} onChange={(event) => setForm({ ...form, stage: event.target.value as OpportunityForm['stage'] })}>{stages.map((stage) => <option key={stage} value={stage}>{label(stage)}</option>)}</select></label>
        <label className="form-row"><span>Notes</span><textarea rows={4} maxLength={4000} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Deal context, requirements, or next steps" /></label>
        <div className="modal-actions"><button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" type="submit" disabled={saving || !customers.length}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Save opportunity'}</button></div>
      </form>
    </Modal>
  </div>
}
