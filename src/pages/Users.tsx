import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { Modal } from '../components/ui/Modal'
import type { ErpUser } from '../types'
import { roleLabels } from '../auth/roles'

export function Users() {
  const [users, setUsers] = useState<ErpUser[]>([])
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [modalError, setModalError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', role: 'sales', password: '' })
  async function load() {
    try { setUsers(await api.getUsers()) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load users') }
  }
  useEffect(() => { void load() }, [])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setModalError(null)
    try {
      const created = await api.createUser(form)
      setUsers((rows) => [...rows, created]); setOpen(false); setError('')
      setForm({ name: '', email: '', role: 'sales', password: '' })
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not create user')
    } finally {
      setSaving(false)
    }
  }
  return <div>
    <PageHeader title="Users & access" subtitle="Manage organization accounts and role-based permissions" actions={<button className="btn btn-primary" type="button" onClick={() => { setModalError(null); setOpen(true) }}>Add user</button>} />
    {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
    <section className="panel"><div className="table-wrap"><table className="data">
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
      <tbody>{users.map((user) => <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td>{roleLabels[user.role]}</td><td>{user.isActive ? 'Active' : 'Inactive'}</td></tr>)}{users.length === 0 && <tr><td colSpan={4} className="muted">No organization users found.</td></tr>}</tbody>
    </table></div></section>
    <Modal title="Add organization user" open={open} onClose={() => { if (!saving) setOpen(false) }} error={modalError} closeDisabled={saving} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)} disabled={saving}>Cancel</button>
      <button className="btn btn-primary" type="submit" form="create-user" disabled={saving}>{saving ? 'Creating…' : 'Create account'}</button>
    </>}>
      <form id="create-user" className="form-grid" onSubmit={(event) => void save(event)}>
        <div className="form-row"><label>Full name</label><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
        <div className="form-row"><label>Email</label><input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
        <div className="form-row"><label>Role</label><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="sales">Order Management</option><option value="procurement">Procurement</option><option value="inventory">Inventory Control</option><option value="finance">Finance &amp; Receivables</option><option value="service_manager">Service Manager</option><option value="field_tech">Field Technician</option><option value="admin">ERP Administrator</option></select></div>
        <div className="form-row"><label>Temporary password (12+ characters)</label><input type="password" minLength={12} required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
      </form>
    </Modal>
  </div>
}
