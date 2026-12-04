import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatCurrencyPrecise, formatDate } from '../utils/format';
export function Contracts() {
    const [rows, setRows] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        customerId: '',
        name: '',
        contractType: 'maintenance',
        coverage: '8x5',
        startDate: '2026-04-01',
        endDate: '2027-03-31',
        annualValue: '',
        slaResponseHours: '8',
        slaResolveHours: '48',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const [contractRows, customerRows] = await Promise.all([
                    api.getContracts(),
                    api.getCustomers(),
                ]);
                setRows(contractRows);
                setCustomers(customerRows);
                setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }));
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load contracts');
            }
        })();
    }, []);
    const filtered = useMemo(() => {
        return rows.filter((c) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                c.contractNo.toLowerCase().includes(q) ||
                c.customerName.toLowerCase().includes(q) ||
                c.name.toLowerCase().includes(q);
            const matchesStatus = status === 'all' || c.status === status;
            return matchesQuery && matchesStatus;
        });
    }, [rows, query, status]);
    const activeValue = rows
        .filter((c) => c.status === 'active')
        .reduce((s, c) => s + c.annualValue, 0);
    async function createContract() {
        try {
            const created = await api.createContract({
                ...form,
                annualValue: Number(form.annualValue || 0),
                slaResponseHours: Number(form.slaResponseHours || 8),
                slaResolveHours: Number(form.slaResolveHours || 48),
            });
            setRows((prev) => [created, ...prev]);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create contract');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Service contracts", subtitle: "SLA and maintenance agreements in MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "New contract"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Contracts", value: rows.length }), _jsx(StatCard, { label: "Active", value: rows.filter((c) => c.status === 'active').length }), _jsx(StatCard, { label: "Active ARR", value: formatCurrencyPrecise(activeValue) }), _jsx(StatCard, { label: "Expiring / expired", value: rows.filter((c) => c.status === 'expired').length })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search contracts" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "draft", children: "Draft" }), _jsx("option", { value: "active", children: "Active" }), _jsx("option", { value: "expired", children: "Expired" }), _jsx("option", { value: "cancelled", children: "Cancelled" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Contract" }), _jsx("th", { children: "Name" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Type" }), _jsx("th", { children: "Coverage" }), _jsx("th", { children: "SLA (resp / resolve)" }), _jsx("th", { children: "Term" }), _jsx("th", { children: "Assets" }), _jsx("th", { children: "Annual value" }), _jsx("th", { children: "Status" })] }) }), _jsx("tbody", { children: filtered.map((c) => (_jsxs("tr", { children: [_jsx("td", { className: "mono", children: c.contractNo }), _jsx("td", { children: c.name }), _jsx("td", { children: c.customerName }), _jsx("td", { children: c.contractType }), _jsx("td", { children: c.coverage }), _jsxs("td", { children: [c.slaResponseHours, "h / ", c.slaResolveHours, "h"] }), _jsxs("td", { children: [formatDate(c.startDate), " \u2192 ", formatDate(c.endDate)] }), _jsx("td", { children: c.assetCount }), _jsx("td", { children: formatCurrencyPrecise(c.annualValue) }), _jsx("td", { children: _jsx(StatusBadge, { value: c.status }) })] }, c.id))) })] }) })] }), _jsx(Modal, { title: "New service contract", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void createContract(), children: "Save draft" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Customer" }), _jsx("select", { value: form.customerId, onChange: (e) => setForm({ ...form, customerId: e.target.value }), children: customers.map((c) => (_jsx("option", { value: c.id, children: c.name }, c.id))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Contract name" }), _jsx("input", { value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Type" }), _jsxs("select", { value: form.contractType, onChange: (e) => setForm({ ...form, contractType: e.target.value }), children: [_jsx("option", { value: "warranty", children: "Warranty" }), _jsx("option", { value: "maintenance", children: "Maintenance" }), _jsx("option", { value: "support", children: "Support" }), _jsx("option", { value: "sla", children: "SLA" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Coverage" }), _jsxs("select", { value: form.coverage, onChange: (e) => setForm({ ...form, coverage: e.target.value }), children: [_jsx("option", { value: "8x5", children: "8x5" }), _jsx("option", { value: "24x7", children: "24x7" }), _jsx("option", { value: "next_business_day", children: "Next business day" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Start date" }), _jsx("input", { type: "date", value: form.startDate, onChange: (e) => setForm({ ...form, startDate: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "End date" }), _jsx("input", { type: "date", value: form.endDate, onChange: (e) => setForm({ ...form, endDate: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "SLA response (hours)" }), _jsx("input", { type: "number", value: form.slaResponseHours, onChange: (e) => setForm({ ...form, slaResponseHours: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "SLA resolve (hours)" }), _jsx("input", { type: "number", value: form.slaResolveHours, onChange: (e) => setForm({ ...form, slaResolveHours: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Annual value" }), _jsx("input", { type: "number", value: form.annualValue, onChange: (e) => setForm({ ...form, annualValue: e.target.value }) })] })] }) })] }));
}
