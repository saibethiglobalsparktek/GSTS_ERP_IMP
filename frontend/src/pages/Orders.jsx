import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatCurrencyPrecise, formatDate } from '../utils/format';
export function Orders() {
    const [orders, setOrders] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [lines, setLines] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [selectedId, setSelectedId] = useState(null);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        customerId: '',
        warehouse: 'WH-WEST',
        requestedDate: '2026-04-15',
        totalAmount: '',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const [orderRows, customerRows] = await Promise.all([api.getOrders(), api.getCustomers()]);
                setOrders(orderRows);
                setCustomers(customerRows);
                setSelectedId(orderRows[0]?.id ?? null);
                setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }));
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load orders');
            }
        })();
    }, []);
    useEffect(() => {
        if (!selectedId) {
            setLines([]);
            return;
        }
        ;
        (async () => {
            try {
                setLines(await api.getOrderLines(selectedId));
            }
            catch {
                setLines([]);
            }
        })();
    }, [selectedId]);
    const filtered = useMemo(() => {
        return orders.filter((o) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                o.orderNo.toLowerCase().includes(q) ||
                o.customerName.toLowerCase().includes(q);
            const matchesStatus = status === 'all' || o.status === status;
            return matchesQuery && matchesStatus;
        });
    }, [orders, query, status]);
    const selected = orders.find((o) => o.id === selectedId) ?? filtered[0];
    async function createOrder() {
        try {
            const created = await api.createOrder({
                customerId: form.customerId,
                warehouse: form.warehouse,
                requestedDate: form.requestedDate,
                subtotal: Number(form.totalAmount || 0),
            });
            setOrders((prev) => [created, ...prev]);
            setSelectedId(created.id);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create order');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Order management", subtitle: "Sales orders persisted in MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "New order"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Orders", value: orders.length }), _jsx(StatCard, { label: "In fulfillment", value: orders.filter((o) => ['confirmed', 'picking', 'shipped'].includes(o.status)).length }), _jsx(StatCard, { label: "Draft", value: orders.filter((o) => o.status === 'draft').length }), _jsx(StatCard, { label: "Pipeline value", value: formatCurrencyPrecise(orders
                            .filter((o) => !['cancelled', 'delivered', 'closed'].includes(o.status))
                            .reduce((s, o) => s + o.totalAmount, 0)) })] }), _jsxs("div", { className: "grid-2", children: [_jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search orders" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "draft", children: "Draft" }), _jsx("option", { value: "confirmed", children: "Confirmed" }), _jsx("option", { value: "picking", children: "Picking" }), _jsx("option", { value: "shipped", children: "Shipped" }), _jsx("option", { value: "delivered", children: "Delivered" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Order" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Date" }), _jsx("th", { children: "Status" }), _jsx("th", { children: "Total" })] }) }), _jsx("tbody", { children: filtered.map((o) => (_jsxs("tr", { onClick: () => setSelectedId(o.id), style: {
                                                    cursor: 'pointer',
                                                    background: selected?.id === o.id ? 'rgba(216,239,233,0.45)' : undefined,
                                                }, children: [_jsx("td", { className: "mono", children: o.orderNo }), _jsx("td", { children: o.customerName }), _jsx("td", { children: formatDate(o.orderDate) }), _jsx("td", { children: _jsx(StatusBadge, { value: o.status }) }), _jsx("td", { children: formatCurrencyPrecise(o.totalAmount) })] }, o.id))) })] }) })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: selected ? selected.orderNo : 'Order detail' }), selected ? _jsx(StatusBadge, { value: selected.status }) : null] }), selected ? (_jsxs("div", { className: "stack", style: { padding: '1rem 1.05rem' }, children: [_jsxs("div", { children: [_jsx("div", { className: "muted", children: "Customer" }), _jsx("strong", { children: selected.customerName })] }), _jsxs("div", { className: "form-grid", children: [_jsxs("div", { children: [_jsx("div", { className: "muted", children: "Order date" }), _jsx("div", { children: formatDate(selected.orderDate) })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Requested" }), _jsx("div", { children: formatDate(selected.requestedDate) })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Warehouse" }), _jsx("div", { className: "mono", children: selected.warehouse })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Sales rep" }), _jsx("div", { children: selected.salesRep })] })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "#" }), _jsx("th", { children: "SKU" }), _jsx("th", { children: "Item" }), _jsx("th", { children: "Qty" }), _jsx("th", { children: "Price" }), _jsx("th", { children: "Total" })] }) }), _jsx("tbody", { children: (lines.length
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
                                                        ]).map((l) => (_jsxs("tr", { children: [_jsx("td", { children: l.lineNo }), _jsx("td", { className: "mono", children: l.sku }), _jsx("td", { children: l.productName }), _jsx("td", { children: l.quantity }), _jsx("td", { children: formatCurrencyPrecise(l.unitPrice) }), _jsx("td", { children: formatCurrencyPrecise(l.lineTotal) })] }, l.id))) })] }) }), _jsxs("div", { style: { display: 'flex', justifyContent: 'space-between' }, children: [_jsx("span", { className: "muted", children: "Tax + shipping included" }), _jsx("strong", { children: formatCurrencyPrecise(selected.totalAmount) })] })] })) : (_jsx("div", { className: "empty", children: "Select an order to view details." }))] })] }), _jsx(Modal, { title: "New sales order", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void createOrder(), children: "Create draft" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Customer" }), _jsx("select", { value: form.customerId, onChange: (e) => setForm({ ...form, customerId: e.target.value }), children: customers.map((c) => (_jsx("option", { value: c.id, children: c.name }, c.id))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Warehouse" }), _jsxs("select", { value: form.warehouse, onChange: (e) => setForm({ ...form, warehouse: e.target.value }), children: [_jsx("option", { children: "WH-WEST" }), _jsx("option", { children: "WH-CENTRAL" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Requested date" }), _jsx("input", { type: "date", value: form.requestedDate, onChange: (e) => setForm({ ...form, requestedDate: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Estimated subtotal" }), _jsx("input", { type: "number", value: form.totalAmount, onChange: (e) => setForm({ ...form, totalAmount: e.target.value }) })] })] }) })] }));
}
