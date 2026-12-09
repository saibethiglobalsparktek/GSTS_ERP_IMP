import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, OrderLine, Product, SalesOrder, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'

export function Orders() {
  const { user } = useAuth()
  const canManageOrders = user.role === 'admin' || user.role === 'sales'
  const [orders, setOrders] = useState<SalesOrder[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [lines, setLines] = useState<OrderLine[]>([])
  const [linesLoading, setLinesLoading] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [invoicedOrderNos, setInvoicedOrderNos] = useState<string[]>([])
  const [warehouses, setWarehouses] = useState<Warehouse[]>([])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    customerId: '',
    warehouse: '',
    requestedDate: '',
  })
  const [orderLines, setOrderLines] = useState([{ productId: '', quantity: '1' }])

  useEffect(() => {
    ;(async () => {
      try {
        const [orderRows, customerRows, productRows, invoiceRows, warehouseRows] = await Promise.all([api.getOrders(), api.getCustomers(), api.getProducts(), api.getInvoices(), api.getWarehouses()])
        setOrders(orderRows)
        setCustomers(customerRows)
        setProducts(productRows.filter((product) => product.productType !== 'service'))
        setInvoicedOrderNos(invoiceRows.map((invoice) => invoice.orderNo).filter((orderNo): orderNo is string => Boolean(orderNo)))
        setWarehouses(warehouseRows)
        setSelectedId(orderRows[0]?.id ?? null)
        const firstStockProduct = productRows.find((product) => product.productType !== 'service')?.id ?? ''
        setForm((f) => ({ ...f, customerId: customerRows.find((customer) => customer.status === 'active')?.id ?? '', warehouse: warehouseRows[0]?.code ?? '' }))
        setOrderLines([{ productId: firstStockProduct, quantity: '1' }])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load orders')
      }
    })()
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setLines([])
      setLinesLoading(false)
      return
    }
    setLinesLoading(true)
    ;(async () => {
      try {
        setLines(await api.getOrderLines(selectedId))
      } catch {
        setLines([])
      } finally {
        setLinesLoading(false)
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
  const activeCustomers = customers.filter((customer) => customer.status === 'active')
  const selectedCustomer = activeCustomers.find((customer) => customer.id === form.customerId)
  const [creatingOrder, setCreatingOrder] = useState(false)

  async function createOrder() {
    if (creatingOrder) return
    setCreatingOrder(true)
    try {
      const created = await api.createOrder({
        customerId: form.customerId,
        warehouse: form.warehouse,
        requestedDate: form.requestedDate || undefined,
        lines: orderLines.map((line) => ({ productId: line.productId, quantity: Number(line.quantity) })),
      })
      setOrders((prev) => [created, ...prev])
      setSelectedId(created.id)
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order')
    } finally {
      setCreatingOrder(false)
    }
  }

  async function changeOrderStatus(action: 'confirm' | 'ship' | 'cancel') {
    if (!selected) return
    if (action === 'cancel' && !window.confirm(`Cancel order ${selected.orderNo}? Reserved stock will be released.`)) return
    try {
      const updated = action === 'confirm'
        ? await api.confirmOrder(selected.id)
        : action === 'ship' ? await api.shipOrder(selected.id) : await api.cancelOrder(selected.id)
      setOrders((rows) => rows.map((order) => order.id === updated.id ? updated : order))
      setError(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update order') }
  }

  async function createInvoice() {
    if (!selected) return
    try {
      const invoice = await api.invoiceOrder(selected.id)
      if (invoice.orderNo) setInvoicedOrderNos((numbers) => [...numbers, invoice.orderNo!])
      setNotice(`Invoice ${invoice.invoiceNo} created.`)
      setError(null)
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create invoice') }
  }

  return (
    <div>
      <PageHeader
        title="Order management"
        subtitle="Create customer orders and track fulfillment from confirmation to delivery."
        actions={canManageOrders ?
          <button className="btn btn-primary" type="button" onClick={() => setOpen(true)}>
            <Plus size={16} />
            New order
          </button>
        : undefined}
      />

      {error ? <p style={{ color: 'var(--danger)' }}>{error}</p> : null}
      {notice && <p style={{ color: 'var(--ok)' }}>{notice}</p>}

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
            {canManageOrders && selected?.status === 'draft' ? <button className="btn btn-secondary" type="button" onClick={() => void changeOrderStatus('confirm')} disabled={linesLoading || lines.length === 0}>Confirm and reserve</button> : null}
            {canManageOrders && selected && ['confirmed', 'picking'].includes(selected.status) ? <button className="btn btn-primary" type="button" onClick={() => void changeOrderStatus('ship')}>Ship order</button> : null}
            {canManageOrders && selected && ['draft', 'confirmed', 'picking'].includes(selected.status) ? <button className="btn btn-secondary" type="button" onClick={() => void changeOrderStatus('cancel')}>Cancel order</button> : null}
            {canManageOrders && selected && ['shipped', 'delivered'].includes(selected.status) && !invoicedOrderNos.includes(selected.orderNo) ? <button className="btn btn-secondary" type="button" onClick={() => void createInvoice()}>Create invoice</button> : null}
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
              {selected.status === 'draft' && !linesLoading && lines.length === 0 && <p className="workflow-error">This draft has no order items, so it cannot be confirmed. Cancel this draft and create a new order with at least one product.</p>}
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

      {canManageOrders && <Modal
        title="New sales order"
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void createOrder()} disabled={creatingOrder || !form.customerId || !form.warehouse || orderLines.some((line) => !line.productId || Number(line.quantity) <= 0)}>
              {creatingOrder ? 'Saving…' : 'Create draft'}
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
              {activeCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · available credit {formatCurrencyPrecise(c.availableCredit)}
                </option>
              ))}
            </select>
            {activeCustomers.length === 0 && <small>Activate a customer account before creating an order.</small>}
          </div>
          {selectedCustomer && <div className="form-row"><label>Credit check</label><span>{formatCurrencyPrecise(selectedCustomer.availableCredit)} available of {formatCurrencyPrecise(selectedCustomer.creditLimit)} · {selectedCustomer.paymentTerms}</span></div>}
          <div className="form-row">
            <label>Warehouse</label>
            <select
              value={form.warehouse}
              onChange={(e) => setForm({ ...form, warehouse: e.target.value })}
            >
              {warehouses.map((warehouse) => <option key={warehouse.code} value={warehouse.code}>{warehouse.code} — {warehouse.name}</option>)}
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
          <div className="form-row" style={{ gridColumn: '1 / -1' }}>
            <label>Order lines</label>
            {orderLines.map((line, index) => <div key={index} style={{ display: 'flex', gap: '.5rem', marginBottom: '.5rem' }}>
              <select aria-label={`Product line ${index + 1}`} value={line.productId} onChange={(event) => setOrderLines((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, productId: event.target.value } : row))}>
                <option value="">Select product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.sku} — {product.name}</option>)}
              </select>
              <input aria-label={`Quantity line ${index + 1}`} type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => setOrderLines((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row))} />
              {orderLines.length > 1 && <button className="btn btn-secondary" type="button" onClick={() => setOrderLines((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>}
            </div>)}
            <button className="btn btn-secondary" type="button" onClick={() => setOrderLines((rows) => [...rows, { productId: products[0]?.id ?? '', quantity: '1' }])}>Add line</button>
          </div>
        </div>
      </Modal>}
    </div>
  )
}
