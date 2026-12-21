import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Boxes, Mic, MicOff, Plus, Search, Send, Sparkles } from 'lucide-react'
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
import { parseOrderCreation, type OrderCreationDraft } from '../utils/orderAssistant'

type AgentActionProposal = {
  kind: 'action'
  id: string
  orderNo: string
  status: string
  action: 'confirm' | 'ship' | 'cancel' | 'invoice'
}

type AgentCreationProposal = {
  kind: 'create'
  customerId: string
  customerName: string
  warehouse: string
  requestedDate: string
  lines: { productId: string; sku: string; productName: string; quantity: number }[]
}

type AgentProposal = AgentActionProposal | AgentCreationProposal

interface SpeechResult {
  isFinal: boolean
  0: { transcript: string }
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechResult>
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string
}

interface BrowserSpeechRecognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition

interface VoiceWindow extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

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
  const [agentInput, setAgentInput] = useState('')
  const [agentBusy, setAgentBusy] = useState(false)
  const [agentReply, setAgentReply] = useState('I can summarize orders or prepare an order action. Try “show order summary” or “ship SO-1234”.')
  const [agentProposal, setAgentProposal] = useState<AgentProposal | null>(null)
  const [agentCreationDraft, setAgentCreationDraft] = useState<OrderCreationDraft | null>(null)
  const [voiceListening, setVoiceListening] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)

  useEffect(() => {
    const voiceWindow = window as VoiceWindow
    setVoiceSupported(Boolean(voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition))
    return () => recognitionRef.current?.abort()
  }, [])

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
  const creationExample = activeCustomers[0] && warehouses[0] && products[0]
    ? `Create an order for ${activeCustomers[0].name} at ${warehouses[0].code}. Add 2 units of ${products[0].sku}.`
    : ''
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

  async function askAgent(messageText = agentInput) {
    const inputText = messageText.trim()
    if (!inputText || agentBusy) return
    setAgentBusy(true)
    try {
      const isCreationRequest = /\b(create|make|new)\b.*\b(order|draft)\b/i.test(inputText)
      const isCreationFollowUp = Boolean(agentCreationDraft)
        && !/\b(confirm|reserve|ship|dispatch|cancel|void|invoice|bill|status|details|open|show|find|summary)\b/i.test(inputText)
      if ((isCreationRequest || isCreationFollowUp) && !canManageOrders) {
        setAgentReply('Your signed-in role cannot create sales orders. Ask a sales or ERP administrator user to create one.')
        setAgentInput('')
        return
      }
      if (isCreationRequest || isCreationFollowUp) {
        const parsed = parseOrderCreation(
          inputText,
          {
            customers: activeCustomers,
            products,
            warehouses,
          },
          isCreationRequest ? undefined : agentCreationDraft ?? undefined,
        )
        if (parsed.ambiguousCustomer) {
          setAgentReply(`I found multiple customers matching that name (${parsed.ambiguousCustomer}). Include the exact customer name.`)
          setAgentCreationDraft(parsed.draft)
          setAgentInput('')
          return
        }
        setAgentCreationDraft(parsed.draft)
        if (parsed.missing.length) {
          const suggestions = parsed.missing.flatMap((field) => {
            if (field === 'customer') {
              const names = activeCustomers.slice(0, 6).map((customer) => customer.name)
              return [names.length
                ? `Active customers in this ERP: ${names.join(', ')}${activeCustomers.length > names.length ? `, and ${activeCustomers.length - names.length} more` : ''}.`
                : 'There are no active customers available for new orders.']
            }
            if (field === 'warehouse') {
              const codes = warehouses.slice(0, 6).map((warehouse) => warehouse.code)
              return [codes.length
                ? `Available warehouses: ${codes.join(', ')}${warehouses.length > codes.length ? `, and ${warehouses.length - codes.length} more` : ''}.`
                : 'There are no active warehouses available.']
            }
            if (field === 'product quantities') {
              const items = products.slice(0, 6).map((product) => `${product.sku} (${product.name})`)
              return [items.length
                ? `Orderable products: ${items.join(', ')}${products.length > items.length ? `, and ${products.length - items.length} more` : ''}. Include a quantity and product SKU or exact name.`
                : 'There are no orderable stock products available.']
            }
            return []
          })
          setAgentReply(`I couldn't match ${parsed.missing.join(', ')} from your request to the current ERP data. Please provide the missing details.${suggestions.length ? ` ${suggestions.join(' ')}` : ''}`)
          setAgentInput('')
          return
        }
        const customer = activeCustomers.find((row) => row.id === parsed.draft.customerId)
        const proposalLines = parsed.draft.lines.map((line) => {
          const product = products.find((row) => row.id === line.productId)
          return {
            productId: line.productId,
            sku: product?.sku ?? '',
            productName: product?.name ?? '',
            quantity: line.quantity,
          }
        })
        setAgentProposal({
          kind: 'create',
          customerId: parsed.draft.customerId,
          customerName: customer?.name ?? '',
          warehouse: parsed.draft.warehouse,
          requestedDate: parsed.draft.requestedDate,
          lines: proposalLines,
        })
        setAgentReply('I found all required details. Review the draft below, then choose Run create draft.')
        setAgentInput('')
        return
      }
      setAgentCreationDraft(null)
      const asksForOrderAction = /\b(confirm|reserve|ship|dispatch|cancel|void|invoice|bill|status|details|open|show)\b/i.test(inputText)
      const hasOrderReference = /\bSO-[A-Z0-9-]+\b/i.test(inputText)
      const message = asksForOrderAction && !hasOrderReference && selectedId && selected
        ? `${inputText} for order ${selected.orderNo}`
        : inputText
      const result = await api.askOrderAgent(message)
      setAgentReply(result.reply)
      if (result.action && result.order) setAgentProposal({ kind: 'action', ...result.order, action: result.action })
      setAgentInput('')
    } catch (err) {
      setAgentReply(err instanceof Error ? err.message : 'The order assistant could not process that request.')
    } finally { setAgentBusy(false) }
  }

  function toggleVoiceCommand() {
    if (voiceListening) {
      recognitionRef.current?.stop()
      return
    }
    const voiceWindow = window as VoiceWindow
    const Recognition = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition
    if (!Recognition) {
      setAgentReply('Voice commands are not supported by this browser. Type your order request instead.')
      return
    }
    const recognition = new Recognition()
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = 'en-US'
    recognition.onresult = (event) => {
      let finalTranscript = ''
      let interimTranscript = ''
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (result.isFinal) finalTranscript += result[0].transcript
        else interimTranscript += result[0].transcript
      }
      const transcript = (finalTranscript || interimTranscript).trim()
      setAgentInput(transcript)
      if (finalTranscript.trim()) {
        recognition.stop()
        void askAgent(finalTranscript.trim())
      }
    }
    recognition.onerror = (event) => {
      const message = event.error === 'not-allowed'
        ? 'Microphone access was denied. Allow microphone permission or type the request.'
        : event.error === 'no-speech'
          ? 'No voice was detected. Try again or type the request.'
          : 'Voice recognition was unavailable. Type the request instead.'
      setAgentReply(message)
    }
    recognition.onend = () => setVoiceListening(false)
    recognitionRef.current = recognition
    setVoiceListening(true)
    setAgentReply('Listening… Say a command such as “create order” or “ship order”.')
    try {
      recognition.start()
    } catch {
      setVoiceListening(false)
      setAgentReply('Voice recognition could not start. Type the request instead.')
    }
  }

  async function runAgentAction() {
    if (!agentProposal || agentBusy) return
    const proposal = agentProposal
    setAgentBusy(true)
    try {
      if (proposal.kind === 'create') {
        const created = await api.createOrder({
          customerId: proposal.customerId,
          warehouse: proposal.warehouse,
          requestedDate: proposal.requestedDate,
          lines: proposal.lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        })
        setOrders((rows) => [created, ...rows])
        setSelectedId(created.id)
        setAgentCreationDraft(null)
        setAgentReply(`Draft ${created.orderNo} created for ${proposal.customerName}.`)
        setAgentProposal(null)
      } else if (proposal.action === 'confirm') {
        const updated = await api.confirmOrder(proposal.id)
        setOrders((rows) => rows.map((order) => order.id === updated.id ? updated : order))
        setAgentReply(`${updated.orderNo} confirmed and stock reserved.`)
        setAgentProposal(null)
      } else if (proposal.action === 'ship') {
        const updated = await api.shipOrder(proposal.id)
        setOrders((rows) => rows.map((order) => order.id === updated.id ? updated : order))
        setAgentReply(`${updated.orderNo} shipped.`)
        setAgentProposal(null)
      } else if (proposal.action === 'cancel') {
        const updated = await api.cancelOrder(proposal.id)
        setOrders((rows) => rows.map((order) => order.id === updated.id ? updated : order))
        setAgentReply(`${updated.orderNo} cancelled and any remaining reservation released.`)
        setAgentProposal(null)
      } else {
        const invoice = await api.invoiceOrder(proposal.id)
        if (invoice.orderNo) setInvoicedOrderNos((numbers) => [...numbers, invoice.orderNo!])
        setAgentReply(`Invoice ${invoice.invoiceNo} created for ${proposal.orderNo}.`)
        setAgentProposal(null)
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'The backend did not confirm the action.'
      setAgentReply(`The backend blocked this action: ${reason} Review the order and choose a valid next step.`)
    } finally { setAgentBusy(false) }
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

      <section className="panel order-agent" aria-label="Order assistant">
        <div className="order-agent-heading"><span className="order-agent-icon"><Sparkles size={17} /></span><div><strong>Order assistant</strong><small>Runs on your ERP backend and order data</small></div></div>
        <p role="status">{agentReply}</p>
        {agentProposal && <div className="order-agent-proposal">
          {agentProposal.kind === 'action' ? (
            <span>Intended action: <strong>{agentProposal.action}</strong> · Order <strong>{agentProposal.orderNo}</strong> · Current status: <strong>{agentProposal.status}</strong></span>
          ) : (
            <div className="order-agent-review">
              <strong>Review draft creation</strong>
              <span>{agentProposal.customerName} · {agentProposal.warehouse} · Requested {formatDate(agentProposal.requestedDate)}</span>
              <span>{agentProposal.lines.map((line) => `${line.quantity} × ${line.sku} (${line.productName})`).join(', ')}</span>
            </div>
          )}
          {(agentProposal.kind === 'create'
            ? canManageOrders
            : agentProposal.action === 'invoice'
              ? user.role === 'admin' || user.role === 'finance'
              : canManageOrders) && <button type="button" className="btn btn-primary" disabled={agentBusy} onClick={() => void runAgentAction()}>{agentBusy ? 'Working…' : agentProposal.kind === 'create' ? 'Run create draft' : `Run ${agentProposal.action}`}</button>}
        </div>}
        <form className="order-agent-form" onSubmit={(event) => { event.preventDefault(); void askAgent() }}>
          <input aria-label="Ask order assistant" value={agentInput} onChange={(event) => setAgentInput(event.target.value)} placeholder="Ask about orders or enter an order action…" />
          <button className="btn btn-secondary order-agent-mic" type="button" disabled={agentBusy} onClick={toggleVoiceCommand} aria-label={voiceListening ? 'Stop voice command' : 'Start voice command'} title={voiceSupported ? 'Voice command' : 'Voice commands are not supported by this browser'}>
            {voiceListening ? <MicOff size={16} /> : <Mic size={16} />}
            {voiceListening ? 'Stop' : 'Voice'}
          </button>
          <button className="btn btn-primary" type="submit" disabled={agentBusy || !agentInput.trim()}><Send size={15} />{agentBusy ? 'Thinking…' : 'Ask'}</button>
        </form>
        <div className="order-agent-prompt-help">
          <small>For a new draft, include a customer, warehouse, product quantity, and requested date. Use names and codes from your ERP.</small>
          {canManageOrders && creationExample && <button className="order-agent-example" type="button" onClick={() => setAgentInput(creationExample)}>Use example with current catalog</button>}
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
