import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { Modal } from '../components/ui/Modal'
import { useToastMessage } from '../components/ui/ToastProvider'
import type { ProductCategory } from '../types'

const emptyForm = { id: '', name: '', code: '', parentId: '' }

export function InventoryCategories() {
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const setError = useToastMessage('error')

  async function load() {
    try {
      setCategories(await api.getProductCategories())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load categories')
    }
  }

  useEffect(() => { void load() }, [])

  function edit(category: ProductCategory) {
    setForm({
      id: category.id,
      name: category.name,
      code: category.code,
      parentId: category.parentId || '',
    })
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setForm(emptyForm)
  }

  async function save() {
    const name = form.name.trim()
    const code = form.code.trim().toUpperCase()
    if (!name || !code) {
      setError('Category name and code are required')
      return
    }
    if (saving) return
    setSaving(true)
    try {
      const body = { name, code, parentId: form.parentId || null }
      const saved = form.id
        ? await api.updateProductCategory(form.id, body)
        : await api.createProductCategory(body)
      setCategories((current) => {
        const next = form.id
          ? current.map((category) => category.id === saved.id ? saved : category)
          : [...current, saved]
        return next.sort((a, b) => a.name.localeCompare(b.name))
      })
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save category')
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    const category = categories.find((row) => row.id === id)
    if (!category || !window.confirm(`Delete category ${category.name}?`)) return
    try {
      await api.deleteProductCategory(id)
      setCategories((current) => current.filter((row) => row.id !== id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete category')
    }
  }

  return (
    <div>
      <PageHeader
        title="Category management"
        subtitle="Create item categories, subcategories, and classification codes."
        actions={<button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>Add category</button>}
      />
      <section className="panel">
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Name</th><th>Code</th><th>Parent</th><th>Actions</th></tr></thead>
            <tbody>
              {categories.map((category) => (
                <tr key={category.id}>
                  <td>{category.name}</td>
                  <td className="mono">{category.code}</td>
                  <td>{category.parentName || 'Top-level'}</td>
                  <td>
                    <button className="btn btn-secondary" type="button" onClick={() => edit(category)}>Edit</button>{' '}
                    <button className="btn btn-secondary" type="button" onClick={() => void remove(category.id)}>Delete</button>
                  </td>
                </tr>
              ))}
              {!categories.length && <tr><td className="empty" colSpan={4}>No categories have been created.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <Modal
        title={form.id ? 'Edit category' : 'Add category'}
        open={open}
        onClose={close}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={close}>Cancel</button>
            <button className="btn btn-primary" type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : form.id ? 'Update category' : 'Add category'}
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row"><label>Category name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="form-row"><label>Classification code</label><input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></div>
          <div className="form-row">
            <label>Parent category</label>
            <select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
              <option value="">No parent (top-level)</option>
              {categories.filter((category) => category.id !== form.id).map((category) => <option key={category.id} value={category.id}>{category.name} ({category.code})</option>)}
            </select>
          </div>
        </div>
      </Modal>
    </div>
  )
}
