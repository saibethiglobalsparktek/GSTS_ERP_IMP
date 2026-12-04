import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatCurrencyPrecise, formatDate } from '../utils/format';
export function Invoices() {
    const [rows, setRows] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        customerId: '',
        dueDate: '2026-05-02',
        totalAmount: '',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const [invoiceRows, customerRows] = await Promise.all([
                    api.getInvoices(),
                    api.getCustomers(),
                ]);
                setRows(invoiceRows);
                setCustomers(customerRows);
                setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }));
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load invoices');
            }
        })();
    }, []);
    const filtered = useMemo(() => {
        return rows.filter((inv) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                inv.invoiceNo.toLowerCase().includes(q) ||
                inv.customerName.toLowerCase().includes(q);
            const matchesStatus = status === 'all' || inv.status === status;
            return matchesQuery && matchesStatus;
        });
    }, [rows, query, status]);
    const outstanding = rows.reduce((s, i) => s + i.balanceDue, 0);
    const overdue = rows.filter((i) => i.status === 'overdue').length;
    async function createInvoice() {
        try {
            const created = await api.createInvoice({
                customerId: form.customerId,
                dueDate: form.dueDate,
                subtotal: Number(form.totalAmount || 0),
            });
            setRows((prev) => [created, ...prev]);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create invoice');
        }
    }
    async function markPaid(id) {
        try {
            const updated = await api.payInvoice(id);
            setRows((prev) => prev.map((inv) => (inv.id === id ? updated : inv)));
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to record payment');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Invoices", subtitle: "Billing and payments stored in MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "New invoice"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Invoices", value: rows.length }), _jsx(StatCard, { label: "Outstanding", value: formatCurrencyPrecise(outstanding) }), _jsx(StatCard, { label: "Overdue", value: overdue }), _jsx(StatCard, { label: "Paid", value: rows.filter((i) => i.status === 'paid').length })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search invoices" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "draft", children: "Draft" }), _jsx("option", { value: "sent", children: "Sent" }), _jsx("option", { value: "partial", children: "Partial" }), _jsx("option", { value: "paid", children: "Paid" }), _jsx("option", { value: "overdue", children: "Overdue" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Invoice" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Order" }), _jsx("th", { children: "Invoice date" }), _jsx("th", { children: "Due date" }), _jsx("th", { children: "Total" }), _jsx("th", { children: "Paid" }), _jsx("th", { children: "Balance" }), _jsx("th", { children: "Status" }), _jsx("th", {})] }) }), _jsx("tbody", { children: filtered.map((inv) => (_jsxs("tr", { children: [_jsx("td", { className: "mono", children: inv.invoiceNo }), _jsx("td", { children: inv.customerName }), _jsx("td", { className: "mono", children: inv.orderNo ?? '—' }), _jsx("td", { children: formatDate(inv.invoiceDate) }), _jsx("td", { children: formatDate(inv.dueDate) }), _jsx("td", { children: formatCurrencyPrecise(inv.totalAmount) }), _jsx("td", { children: formatCurrencyPrecise(inv.amountPaid) }), _jsx("td", { children: formatCurrencyPrecise(inv.balanceDue) }), _jsx("td", { children: _jsx(StatusBadge, { value: inv.status }) }), _jsx("td", { children: inv.status !== 'paid' && inv.status !== 'void' ? (_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => void markPaid(inv.id), children: "Record payment" })) : null })] }, inv.id))) })] }) })] }), _jsx(Modal, { title: "Create invoice", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void createInvoice(), children: "Save draft" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Customer" }), _jsx("select", { value: form.customerId, onChange: (e) => setForm({ ...form, customerId: e.target.value }), children: customers.map((c) => (_jsx("option", { value: c.id, children: c.name }, c.id))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Due date" }), _jsx("input", { type: "date", value: form.dueDate, onChange: (e) => setForm({ ...form, dueDate: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Subtotal" }), _jsx("input", { type: "number", value: form.totalAmount, onChange: (e) => setForm({ ...form, totalAmount: e.target.value }) })] })] }) })] }));
}
