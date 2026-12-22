import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { Modal } from '../components/ui/Modal'
import type { ErpUser } from '../types'
import { roleLabels } from '../auth/roles'
import { useToastMessage } from '../components/ui/ToastProvider'
import { useAgentCreateRequest } from '../hooks/useAgentCreateRequest'

export function Users() {
  const [users, setUsers] = useState<ErpUser[]>([])
  const [open, setOpen] = useState(false)
  useAgentCreateRequest('users', () => setOpen(true))
  const setError = useToastMessage('error')
  const [form, setForm] = useState({ name: '', email: '', role: 'sales', password: '' })
  async function load() {
    try { setUsers(await api.getUsers()) }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load users') }
  }
  useEffect(() => { void load() }, [])
  async function save() {
    try {
      const created = await api.createUser(form)
      setUsers((rows) => [...rows, created]); setOpen(false); setError('')
      setForm({ name: '', email: '', role: 'sales', password: '' })
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create user') }
  }
  return <div>
    <PageHeader title="Users & access" subtitle="Manage organization accounts and role-based permissions" actions={<button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>Add user</button>} />
    <section className="panel"><div className="table-wrap"><table className="data">
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead>
      <tbody>{users.map((user) => <tr key={user.id}><td>{user.name}</td><td>{user.email}</td><td>{roleLabels[user.role]}</td><td>{user.isActive ? 'Active' : 'Inactive'}</td></tr>)}</tbody>
    </table></div></section>
    <Modal title="Add organization user" open={open} onClose={() => setOpen(false)} footer={<>
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>Cancel</button>
      <button className="btn btn-primary" type="button" onClick={() => void save()}>Create account</button>
    </>}>
      <div className="form-grid">
        <div className="form-row"><label>Full name</label><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div>
        <div className="form-row"><label>Email</label><input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
        <div className="form-row"><label>Role</label><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="sales">Sales &amp; Order Management</option><option value="inventory">Inventory Control</option><option value="finance">Finance &amp; Receivables</option><option value="field_tech">Field Service</option><option value="admin">ERP Administrator</option></select></div>
        <div className="form-row"><label>Temporary password (12+ characters)</label><input type="password" minLength={12} required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
      </div>
    </Modal>
  </div>
}
