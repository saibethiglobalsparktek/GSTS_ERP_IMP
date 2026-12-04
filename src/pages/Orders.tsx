import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, OrderLine, SalesOrder } from '../types'

export function Orders() {
  const [orders, setOrders] = useState<SalesOrder[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [lines, setLines] = useState<OrderLine[]>([])
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    customerId: '',
    warehouse: 'WH-WEST',
    requestedDate: '2026-04-15',
    totalAmount: '',
  })

  useEffect(() => {
    ;(async () => {
      try {
        const [orderRows, customerRows] = await Promise.all([api.getOrders(), api.getCustomers()])
        setOrders(orderRows)
        setCustomers(customerRows)
        setSelectedId(orderRows[0]?.id ?? null)
        setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load orders')
      }
    })()
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setLines([])
      return
    }
    ;(async () => {
      try {
        setLines(await api.getOrderLines(selectedId))
      } catch {
        setLines([])
      }
    })()
  }, [selectedId])

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      const q = query.toLowerCase()
      const matchesQuery =
        !q ||
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q)
      const matchesStatus = status === 'all' || o.status === status
      return matchesQuery && matchesStatus
    })
  }, [orders, query, status])

  const selected = orders.find((o) => o.id === selectedId) ?? filtered[0]

  async function createOrder() {
    try {
      const created = await api.createOrder({
        customerId: form.customerId,
        warehouse: form.warehouse,
        requestedDate: form.requestedDate,
        subtotal: Number(form.totalAmount || 0),
      })
      setOrders((prev) => [created, ...prev])
      setSelectedId(created.id)
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order')
    }
  }

  return (
    <div>
      <PageHeader
        title="Order management"
        subtitle="Sales orders persisted in MySQL."
        actions={
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
            <Plus size={16} />
            New order
          </button>
        }
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}

      <div className="stats-grid">
        <StatCard label="Orders" value={orders.length} />
        <StatCard
          label="In fulfillment"
          value={orders.filter((o) => ['confirmed', 'picking', 'shipped'].includes(o.status)).length}
        />
        <StatCard label="Draft" value={orders.filter((o) => o.status === 'draft').length} />
        <StatCard
          label="Pipeline value"
          value={formatCurrencyPrecise(
            orders
              .filter((o) => !['cancelled', 'delivered', 'closed'].includes(o.status))
              .reduce((s, o) => s + o.totalAmount, 0),
          )}
        />
      </div>

      <div className="grid-2">
        <section className="panel">
          <div className="toolbar">
            <label className="field">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search orders"
              />
            </label>
            <label className="field">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="confirmed">Confirmed</option>
                <option value="picking">Picking</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedId(o.id)}
                    style={{
                      cursor: 'pointer',
                      background: selected?.id === o.id ? 'rgba(216,239,233,0.45)' : undefined,
                    }}
                  >
                    <td className="mono">{o.orderNo}</td>
                    <td>{o.customerName}</td>
                    <td>{formatDate(o.orderDate)}</td>
                    <td>
                      <StatusBadge value={o.status} />
                    </td>
                    <td>{formatCurrencyPrecise(o.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>{selected ? selected.orderNo : 'Order detail'}</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
          </div>
          {selected ? (
            <div className="stack" style={{ padding: '1rem 1.05rem' }}>
              <div>
                <div className="muted">Customer</div>
                <strong>{selected.customerName}</strong>
              </div>
              <div className="form-grid">
                <div>
                  <div className="muted">Order date</div>
                  <div>{formatDate(selected.orderDate)}</div>
                </div>
                <div>
                  <div className="muted">Requested</div>
                  <div>{formatDate(selected.requestedDate)}</div>
                </div>
                <div>
                  <div className="muted">Warehouse</div>
                  <div className="mono">{selected.warehouse}</div>
                </div>
                <div>
                  <div className="muted">Sales rep</div>
                  <div>{selected.salesRep}</div>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>SKU</th>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(lines.length
                      ? lines
                      : [
                          {
                            id: 'placeholder',
                            orderId: selected.id,
                            lineNo: 1,
                            sku: '—',
                            productName: 'No line items yet',
                            quantity: selected.lineCount,
                            qtyShipped: 0,
                            unitPrice: selected.subtotal,
                            lineTotal: selected.subtotal,
                          },
                        ]
                    ).map((l) => (
                      <tr key={l.id}>
                        <td>{l.lineNo}</td>
                        <td className="mono">{l.sku}</td>
                        <td>{l.productName}</td>
                        <td>{l.quantity}</td>
                        <td>{formatCurrencyPrecise(l.unitPrice)}</td>
                        <td>{formatCurrencyPrecise(l.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="muted">Tax + shipping included</span>
                <strong>{formatCurrencyPrecise(selected.totalAmount)}</strong>
              </div>
            </div>
          ) : (
            <div className="empty">Select an order to view details.</div>
          )}
        </section>
      </div>

      <Modal
        title="New sales order"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void createOrder()}>
              Create draft
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="form-row">
            <label>Customer</label>
            <select
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value })}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>Warehouse</label>
            <select
              value={form.warehouse}
              onChange={(e) => setForm({ ...form, warehouse: e.target.value })}
            >
              <option>WH-WEST</option>
              <option>WH-CENTRAL</option>
            </select>
          </div>
          <div className="form-row">
            <label>Requested date</label>
            <input
              type="date"
              value={form.requestedDate}
              onChange={(e) => setForm({ ...form, requestedDate: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label>Estimated subtotal</label>
            <input
              type="number"
              value={form.totalAmount}
              onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
