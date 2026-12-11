import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Boxes, Plus, Search } from 'lucide-react'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Modal } from '../components/ui/Modal'
import { SelectMenu } from '../components/ui/SelectMenu'
import { api } from '../api/client'
import { formatCurrencyPrecise, formatDate } from '../utils/format'
import type { Customer, OrderLine, Product, SalesOrder, Warehouse } from '../types'
import { useAuth } from '../auth/AuthGate'
import { useToastMessage } from '../components/ui/ToastProvider'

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
  const [loading, setLoading] = useState(true)
  const [busyAction, setBusyAction] = useState(false)
  const setNotice = useToastMessage('success')
  const setError = useToastMessage('error')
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
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    let active = true
    if (!selectedId) {
      setLines([])
      setLinesLoading(false)
      return () => { active = false }
    }
    setLines([])
    setLinesLoading(true)
    ;(async () => {
      try {
        const orderLines = await api.getOrderLines(selectedId)
        if (active) {
          setLines(orderLines)
          if (!orderLines.length && orders.find((order) => order.id === selectedId)?.status === 'draft') {
            setError('This draft has no order items, so it cannot be confirmed. Cancel this draft and create a new order with at least one product.')
          }
        }
      } catch (err) {
        if (active) {
          setLines([])
          setError(err instanceof Error ? err.message : 'Could not load order items')
        }
      } finally {
        if (active) setLinesLoading(false)
      }
    })()
    return () => { active = false }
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
  useEffect(() => {
    if (!filtered.some((order) => order.id === selectedId)) {
      setSelectedId(filtered[0]?.id ?? null)
    }
  }, [filtered, selectedId])
  const activeCustomers = customers.filter((customer) => customer.status === 'active')
  const selectedCustomer = activeCustomers.find((customer) => customer.id === form.customerId)
  const [creatingOrder, setCreatingOrder] = useState(false)

  async function startNewOrder() {
    setError(null)
    try {
      // Refresh the catalog when opening the form so products added in Inventory
      // while this page is open are available immediately.
      const productRows = await api.getProducts()
      const orderableProducts = productRows.filter((product) => product.productType !== 'service')
      setProducts(orderableProducts)
      setOrderLines((current) => current.map((line, index) => ({
        ...line,
        productId: orderableProducts.some((product) => product.id === line.productId)
          ? line.productId
          : index === 0 ? orderableProducts[0]?.id ?? '' : '',
      })))
      setOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not refresh the product catalog')
    }
  }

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
    if (!selected || busyAction) return
    if (action === 'cancel' && !window.confirm(`Cancel order ${selected.orderNo}? Reserved stock will be released.`)) return
    setBusyAction(true)
    setError(null)
    setNotice('')
    try {
      const updated = action === 'confirm'
        ? await api.confirmOrder(selected.id)
        : action === 'ship' ? await api.shipOrder(selected.id) : await api.cancelOrder(selected.id)
      setOrders((rows) => rows.map((order) => order.id === updated.id ? updated : order))
      setNotice(`Order ${updated.orderNo} ${action === 'confirm' ? 'confirmed' : action === 'ship' ? 'shipped' : 'cancelled'}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update order')
    } finally {
      setBusyAction(false)
    }
  }

  async function createInvoice() {
    if (!selected || busyAction) return
    setBusyAction(true)
    setError(null)
    setNotice('')
    try {
      const invoice = await api.invoiceOrder(selected.id)
      if (invoice.orderNo) setInvoicedOrderNos((numbers) => [...numbers, invoice.orderNo!])
      setNotice(`Invoice ${invoice.invoiceNo} created.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create invoice')
    } finally {
      setBusyAction(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Order management"
        subtitle="Create customer orders and track fulfillment from confirmation to delivery."
        actions={canManageOrders ? (
        <button className="btn btn-primary" type="button" onClick={() => void startNewOrder()}>
            <Plus size={16} />
            New order
          </button>
        ) : undefined}
      />

      <section className="crm-pipeline-banner" aria-label="Sales order workflow">
        <div className="crm-banner-intro">
        <span className="crm-banner-icon"><Boxes size={18} /></span>
        <span><strong>Order management · Fulfillment</strong><small>Confirm orders to reserve stock, ship items, and invoice completed deliveries.</small></span>
        </div>
        <div className="crm-pipeline" aria-label="Draft, fulfillment, shipment, invoice">
        <span>Draft</span><ArrowRight size={14} /><span>Fulfill</span><ArrowRight size={14} /><span>Ship</span><ArrowRight size={14} /><span className="crm-outcomes">Invoice</span>
        </div>
      </section>

      <div className="stats-grid order-stat-grid">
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

      <div className="grid-2 order-workspace">
        <section className="panel">
          <div className="toolbar lead-toolbar order-toolbar">
            <label className="field">
              <Search size={15} />
              <input
                aria-label="Search orders"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search orders"
              />
            </label>
            <label className="field">
              <select aria-label="Filter orders by status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="confirmed">Confirmed</option>
                <option value="picking">Picking</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
                <option value="closed">Closed</option>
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
                    aria-selected={selected?.id === o.id}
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
                {!filtered.length && <tr><td colSpan={5} className="empty">{loading ? 'Loading orders…' : orders.length ? 'No orders match these filters.' : 'No orders yet. Create a draft to start fulfillment.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>{selected ? selected.orderNo : 'Order detail'}</h2>
            {selected ? <StatusBadge value={selected.status} /> : null}
            {selected ? <div className="order-actions">
              {canManageOrders && selected.status === 'draft' ? <button className="btn btn-secondary" type="button" onClick={() => void changeOrderStatus('confirm')} disabled={busyAction || linesLoading || lines.length === 0}>{busyAction ? 'Updating…' : 'Confirm and reserve'}</button> : null}
              {canManageOrders && ['confirmed', 'picking'].includes(selected.status) ? <button className="btn btn-primary" type="button" disabled={busyAction} onClick={() => void changeOrderStatus('ship')}>{busyAction ? 'Updating…' : 'Ship order'}</button> : null}
              {canManageOrders && ['draft', 'confirmed', 'picking'].includes(selected.status) ? <button className="btn btn-secondary" type="button" disabled={busyAction} onClick={() => void changeOrderStatus('cancel')}>Cancel order</button> : null}
              {canManageOrders && ['shipped', 'delivered'].includes(selected.status) && !invoicedOrderNos.includes(selected.orderNo) ? <button className="btn btn-primary" type="button" disabled={busyAction} onClick={() => void createInvoice()}>{busyAction ? 'Creating…' : 'Create invoice'}</button> : null}
            </div> : null}
          </div>
          {selected ? (
            <div className="stack order-detail-body">
              <div className="lead-profile-intro">
                <span className="lead-avatar"><Boxes size={20} /></span>
                <div><strong>{selected.customerName}</strong><span>{selected.orderNo} · {selected.warehouse}</span></div>
              </div>
              <div className="lead-contact-grid">
                <div><small>Order date</small><span>{formatDate(selected.orderDate)}</span></div>
                <div><small>Requested date</small><span>{formatDate(selected.requestedDate)}</span></div>
                <div><small>Warehouse</small><span className="mono">{selected.warehouse}</span></div>
                <div><small>Sales representative</small><span>{selected.salesRep || 'Not assigned'}</span></div>
              </div>
              <div className="order-items">
                <h3>Order items</h3>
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
                    {linesLoading ? (
                      <tr><td colSpan={6}>Loading order items…</td></tr>
                    ) : lines.length ? (
                      lines.map((l) => (
                      <tr key={l.id}>
                        <td>{l.lineNo}</td>
                        <td className="mono">{l.sku}</td>
                        <td>{l.productName}</td>
                        <td>{l.quantity}</td>
                        <td>{formatCurrencyPrecise(l.unitPrice)}</td>
                        <td>{formatCurrencyPrecise(l.lineTotal)}</td>
                      </tr>
                      ))
                    ) : (
                      <tr><td colSpan={6}>No order items recorded.</td></tr>
                    )}
                  </tbody>
                </table>
                </div>
              </div>
              <div className="order-total">
                <span>Subtotal {formatCurrencyPrecise(selected.subtotal)} · Tax + shipping included</span>
                <strong>{formatCurrencyPrecise(selected.totalAmount)}</strong>
              </div>
            </div>
          ) : (
            <div className="empty">{loading ? 'Loading orders…' : 'Select an order to view fulfillment and item details.'}</div>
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
            <SelectMenu label="Customer" value={form.customerId} searchable options={activeCustomers.map((c) => ({ value: c.id, label: `${c.name} · available credit ${formatCurrencyPrecise(c.availableCredit)}` }))} onChange={(customerId) => setForm({ ...form, customerId })} />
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
            {orderLines.map((line, index) =>             <div key={index} className="order-form-line">
              <SelectMenu label={`Product line ${index + 1}`} value={line.productId} searchable options={[{ value: '', label: 'Select product' }, ...products.map((product) => ({ value: product.id, label: `${product.sku} — ${product.name}` }))]} onChange={(productId) => setOrderLines((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, productId } : row))} />
              <input aria-label={`Quantity line ${index + 1}`} type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => setOrderLines((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row))} />
              {orderLines.length > 1 && <button className="btn btn-secondary" type="button" onClick={() => setOrderLines((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>Remove</button>}
            </div>)}
            {products.length === 0 && <small>No orderable products found. Add a stock product in Inventory, then reopen this form.</small>}
            <button className="btn btn-secondary" type="button" onClick={() => setOrderLines((rows) => [...rows, { productId: products[0]?.id ?? '', quantity: '1' }])}>Add line</button>
          </div>
        </div>
      </Modal>}
    </div>
  )
}
