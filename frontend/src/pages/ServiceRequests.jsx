import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatDateTime } from '../utils/format';
export function ServiceRequests() {
    const [rows, setRows] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [assets, setAssets] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [selectedId, setSelectedId] = useState(null);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        customerId: '',
        assetTag: '',
        priority: 'medium',
        requestType: 'break_fix',
        subject: '',
        description: '',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const [requests, customerRows, assetRows] = await Promise.all([
                    api.getServiceRequests(),
                    api.getCustomers(),
                    api.getAssets(),
                ]);
                setRows(requests);
                setCustomers(customerRows);
                setAssets(assetRows);
                setSelectedId(requests[0]?.id ?? null);
                setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }));
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load service requests');
            }
        })();
    }, []);
    const filtered = useMemo(() => {
        return rows.filter((r) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                r.requestNo.toLowerCase().includes(q) ||
                r.customerName.toLowerCase().includes(q) ||
                r.subject.toLowerCase().includes(q);
            const matchesStatus = status === 'all' || r.status === status;
            return matchesQuery && matchesStatus;
        });
    }, [rows, query, status]);
    const selected = rows.find((r) => r.id === selectedId) ?? filtered[0];
    async function createRequest() {
        try {
            const created = await api.createServiceRequest(form);
            setRows((prev) => [created, ...prev]);
            setSelectedId(created.id);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create request');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Service requests", subtitle: "Incidents and planned work stored in MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "New request"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Requests", value: rows.length }), _jsx(StatCard, { label: "Open queue", value: rows.filter((r) => !['resolved', 'closed', 'cancelled'].includes(r.status)).length }), _jsx(StatCard, { label: "Critical", value: rows.filter((r) => r.priority === 'critical').length }), _jsx(StatCard, { label: "Break / fix", value: rows.filter((r) => r.requestType === 'break_fix').length })] }), _jsxs("div", { className: "grid-2", children: [_jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search requests" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "open", children: "Open" }), _jsx("option", { value: "assigned", children: "Assigned" }), _jsx("option", { value: "in_progress", children: "In progress" }), _jsx("option", { value: "resolved", children: "Resolved" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Request" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Type" }), _jsx("th", { children: "Priority" }), _jsx("th", { children: "Status" })] }) }), _jsx("tbody", { children: filtered.map((r) => (_jsxs("tr", { onClick: () => setSelectedId(r.id), style: {
                                                    cursor: 'pointer',
                                                    background: selected?.id === r.id ? 'rgba(216,239,233,0.45)' : undefined,
                                                }, children: [_jsx("td", { className: "mono", children: r.requestNo }), _jsx("td", { children: r.customerName }), _jsx("td", { children: r.requestType.replaceAll('_', ' ') }), _jsx("td", { children: _jsx(StatusBadge, { value: r.priority }) }), _jsx("td", { children: _jsx(StatusBadge, { value: r.status }) })] }, r.id))) })] }) })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: selected ? selected.requestNo : 'Request detail' }), selected ? _jsx(StatusBadge, { value: selected.status }) : null] }), selected ? (_jsxs("div", { className: "stack", style: { padding: '1rem 1.05rem' }, children: [_jsxs("div", { children: [_jsx("strong", { children: selected.subject }), _jsx("p", { className: "muted", children: selected.description })] }), _jsxs("div", { className: "form-grid", children: [_jsxs("div", { children: [_jsx("div", { className: "muted", children: "Customer" }), _jsx("div", { children: selected.customerName })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Asset" }), _jsx("div", { className: "mono", children: selected.assetTag ?? '—' })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Contract" }), _jsx("div", { className: "mono", children: selected.contractNo ?? '—' })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Assignee" }), _jsx("div", { children: selected.assignee ?? 'Unassigned' })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Reported" }), _jsx("div", { children: formatDateTime(selected.reportedAt) })] }), _jsxs("div", { children: [_jsx("div", { className: "muted", children: "Due" }), _jsx("div", { children: formatDateTime(selected.dueAt) })] })] })] })) : (_jsx("div", { className: "empty", children: "Select a service request." }))] })] }), _jsxs(Modal, { title: "New service request", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void createRequest(), children: "Create request" })] }), children: [_jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Customer" }), _jsx("select", { value: form.customerId, onChange: (e) => setForm({ ...form, customerId: e.target.value, assetTag: '' }), children: customers.map((c) => (_jsx("option", { value: c.id, children: c.name }, c.id))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Asset (optional)" }), _jsxs("select", { value: form.assetTag, onChange: (e) => setForm({ ...form, assetTag: e.target.value }), children: [_jsx("option", { value: "", children: "None" }), assets
                                                .filter((a) => a.customerId === form.customerId)
                                                .map((a) => (_jsxs("option", { value: a.assetTag, children: [a.assetTag, " \u2014 ", a.name] }, a.id)))] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Priority" }), _jsxs("select", { value: form.priority, onChange: (e) => setForm({ ...form, priority: e.target.value }), children: [_jsx("option", { value: "low", children: "Low" }), _jsx("option", { value: "medium", children: "Medium" }), _jsx("option", { value: "high", children: "High" }), _jsx("option", { value: "critical", children: "Critical" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Type" }), _jsxs("select", { value: form.requestType, onChange: (e) => setForm({ ...form, requestType: e.target.value }), children: [_jsx("option", { value: "break_fix", children: "Break / fix" }), _jsx("option", { value: "preventive", children: "Preventive" }), _jsx("option", { value: "install", children: "Install" }), _jsx("option", { value: "inspection", children: "Inspection" }), _jsx("option", { value: "consulting", children: "Consulting" })] })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Subject" }), _jsx("input", { value: form.subject, onChange: (e) => setForm({ ...form, subject: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Description" }), _jsx("textarea", { rows: 3, value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) })] })] })] }));
}
