import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { Modal } from '../components/ui/Modal'
import { useToastMessage } from '../components/ui/ToastProvider'
import type { Warehouse } from '../types'

const emptyForm = {
  id: '',
  code: '',
  name: '',
  isActive: true,
  line1: '',
  line2: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'US',
}

export function Warehouses() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const setError = useToastMessage('error')

  async function load() {
    try {
      setWarehouses(await api.getWarehouses(true))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load warehouses')
    }
  }

  useEffect(() => { void load() }, [])

  function edit(warehouse: Warehouse) {
    setForm({
      id: warehouse.id,
      code: warehouse.code,
      name: warehouse.name,
      isActive: warehouse.isActive,
      line1: warehouse.line1,
      line2: warehouse.line2,
      city: warehouse.city,
      state: warehouse.state,
      postalCode: warehouse.postalCode,
      country: warehouse.country || 'US',
    })
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setForm(emptyForm)
  }

  async function save() {
    const code = form.code.trim().toUpperCase()
    const name = form.name.trim()
    const line1 = form.line1.trim()
    const city = form.city.trim()
    if (!code || !name || !line1 || !city) {
      setError('Warehouse code, name, address line, and city are required')
      return
    }
    if (saving) return
    setSaving(true)
    try {
      const body = {
        name,
        line1,
        line2: form.line2.trim(),
        city,
        state: form.state.trim(),
        postalCode: form.postalCode.trim(),
        country: form.country.trim().toUpperCase() || 'US',
        isActive: form.isActive,
      }
      const saved = form.id
        ? await api.updateWarehouse(form.id, body)
        : await api.createWarehouse({ ...body, code })
      setWarehouses((current) => {
        const next = form.id
          ? current.map((warehouse) => warehouse.id === saved.id ? saved : warehouse)
          : [...current, saved]
        return next.sort((a, b) => a.name.localeCompare(b.name))
      })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save warehouse')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Warehouse / location management"
        subtitle="Create warehouses and storage locations, and maintain location details."
        actions={<button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>Add warehouse</button>}
      />
      <section className="panel">
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Code</th><th>Name</th><th>Location</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {warehouses.map((warehouse) => (
                <tr key={warehouse.id}>
                  <td className="mono">{warehouse.code}</td>
                  <td>{warehouse.name}</td>
                  <td>{[warehouse.line1, warehouse.city, warehouse.state].filter(Boolean).join(', ') || 'No address'}</td>
                  <td>{warehouse.isActive ? 'Active' : 'Inactive'}</td>
                  <td><button className="btn btn-secondary" type="button" onClick={() => edit(warehouse)}>Edit</button></td>
                </tr>
              ))}
              {!warehouses.length && <tr><td className="empty" colSpan={5}>No warehouses have been created.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <Modal
        title={form.id ? 'Edit warehouse' : 'Add warehouse'}
        open={open}
        onClose={close}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={close}>Cancel</button>
            <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : form.id ? 'Update warehouse' : 'Add warehouse'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row"><label>Warehouse code</label><input disabled={Boolean(form.id)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></div>
          <div className="form-row"><label>Warehouse name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="form-row"><label>Address line 1</label><input value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} /></div>
          <div className="form-row"><label>Address line 2</label><input value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} /></div>
          <div className="form-row"><label>City</label><input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
          <div className="form-row"><label>State / region</label><input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></div>
          <div className="form-row"><label>Postal code</label><input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} /></div>
          <div className="form-row"><label>Country code</label><input maxLength={2} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })} /></div>
          <div className="form-row"><label>Active</label><select value={form.isActive ? 'active' : 'inactive'} onChange={(e) => setForm({ ...form, isActive: e.target.value === 'active' })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
        </div>
      </Modal>
    </div>
  )
}
