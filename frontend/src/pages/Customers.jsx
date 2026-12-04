import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatCurrency } from '../utils/format';
export function Customers() {
    const [rows, setRows] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [selectedId, setSelectedId] = useState(null);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        name: '',
        industry: '',
        email: '',
        phone: '',
        city: '',
        state: '',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const data = await api.getCustomers();
                setRows(data);
                setSelectedId(data[0]?.id ?? null);
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load customers');
            }
        })();
    }, []);
    const filtered = useMemo(() => {
        return rows.filter((c) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                c.name.toLowerCase().includes(q) ||
                c.customerNo.toLowerCase().includes(q) ||
                c.industry.toLowerCase().includes(q);
            const matchesStatus = status === 'all' || c.status === status;
            return matchesQuery && matchesStatus;
        });
    }, [rows, query, status]);
    const selected = rows.find((c) => c.id === selectedId) ?? filtered[0];
    async function addCustomer() {
        try {
            const created = await api.createCustomer(form);
            setRows((prev) => [created, ...prev]);
            setSelectedId(created.id);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create customer');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Customers", subtitle: "CRM accounts loaded from MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "Add customer"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Accounts", value: rows.length }), _jsx(StatCard, { label: "Active", value: rows.filter((c) => c.status === 'active').length }), _jsx(StatCard, { label: "Prospects", value: rows.filter((c) => c.status === 'prospect').length }), _jsx(StatCard, { label: "Portfolio LTV", value: formatCurrency(rows.reduce((s, c) => s + c.lifetimeValue, 0)) })] }), _jsxs("div", { className: "grid-2", children: [_jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search customers" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "active", children: "Active" }), _jsx("option", { value: "prospect", children: "Prospect" }), _jsx("option", { value: "inactive", children: "Inactive" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Customer #" }), _jsx("th", { children: "Name" }), _jsx("th", { children: "Industry" }), _jsx("th", { children: "Location" }), _jsx("th", { children: "Status" })] }) }), _jsx("tbody", { children: filtered.map((c) => (_jsxs("tr", { onClick: () => setSelectedId(c.id), style: {
                                                    cursor: 'pointer',
                                                    background: selected?.id === c.id ? 'rgba(216,239,233,0.45)' : undefined,
                                                }, children: [_jsx("td", { className: "mono", children: c.customerNo }), _jsx("td", { children: c.name }), _jsx("td", { children: c.industry }), _jsxs("td", { children: [c.city, ", ", c.state] }), _jsx("td", { children: _jsx(StatusBadge, { value: c.status }) })] }, c.id))) })] }) })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: "Account profile" }), selected ? _jsx(StatusBadge, { value: selected.status }) : null] }), selected ? (_jsxs("div", { className: "stack", style: { padding: '1rem 1.05rem' }, children: [_jsxs("div", { children: [_jsx("div", { className: "mono muted", children: selected.customerNo }), _jsx("strong", { style: { fontSize: '1.15rem' }, children: selected.name })] }), _jsxs("div", { className: "form-grid", children: [_jsxs("div", { children: [_jsx("div", { className: "muted", children: "Industry" }), _jsx("div", { children: selected.industry })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Account manager" }), _jsx("div", { children: selected.accountManager || '—' })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Email" }), _jsx("div", { children: selected.email })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Phone" }), _jsx("div", { children: selected.phone })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Credit limit" }), _jsx("div", { children: formatCurrency(selected.creditLimit) })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Payment terms" }), _jsx("div", { children: selected.paymentTerms })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Open orders" }), _jsx("div", { children: selected.openOrders })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Lifetime value" }), _jsx("div", { children: formatCurrency(selected.lifetimeValue) })] })] })] })) : (_jsx("div", { className: "empty", children: "Select a customer." }))] })] }), _jsx(Modal, { title: "Add customer", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void addCustomer(), children: "Save customer" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Name" }), _jsx("input", { value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Industry" }), _jsx("input", { value: form.industry, onChange: (e) => setForm({ ...form, industry: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Email" }), _jsx("input", { value: form.email, onChange: (e) => setForm({ ...form, email: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Phone" }), _jsx("input", { value: form.phone, onChange: (e) => setForm({ ...form, phone: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "City" }), _jsx("input", { value: form.city, onChange: (e) => setForm({ ...form, city: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "State" }), _jsx("input", { value: form.state, onChange: (e) => setForm({ ...form, state: e.target.value }) })] })] }) })] }));
}
