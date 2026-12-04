import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatDateTime } from '../utils/format';
export function FieldServices() {
    const [rows, setRows] = useState([]);
    const [requests, setRequests] = useState([]);
    const [technicians, setTechnicians] = useState(['Jordan Lee', 'Casey Nguyen']);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [status, setStatus] = useState('all');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        requestNo: '',
        technician: 'Jordan Lee',
        site: '',
        scheduledStart: '2026-04-04T09:00',
        scheduledEnd: '2026-04-04T12:00',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const [workOrders, serviceRequests, techRows] = await Promise.all([
                    api.getWorkOrders(),
                    api.getServiceRequests(),
                    api.getTechnicians(),
                ]);
                setRows(workOrders);
                setRequests(serviceRequests);
                if (techRows.length) {
                    setTechnicians(techRows.map((t) => t.name));
                    setForm((f) => ({
                        ...f,
                        technician: techRows[0].name,
                        requestNo: serviceRequests[0]?.requestNo ?? '',
                    }));
                }
                else {
                    setForm((f) => ({ ...f, requestNo: serviceRequests[0]?.requestNo ?? '' }));
                }
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load field services');
            }
        })();
    }, []);
    const filtered = useMemo(() => {
        return rows.filter((w) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                w.workOrderNo.toLowerCase().includes(q) ||
                w.customerName.toLowerCase().includes(q) ||
                w.technician.toLowerCase().includes(q);
            const matchesStatus = status === 'all' || w.status === status;
            return matchesQuery && matchesStatus;
        });
    }, [rows, query, status]);
    async function advanceStatus(id) {
        try {
            const updated = await api.advanceWorkOrder(id);
            setRows((prev) => prev.map((w) => (w.id === id ? updated : w)));
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to advance work order');
        }
    }
    async function createWorkOrder() {
        try {
            const created = await api.createWorkOrder({
                requestNo: form.requestNo,
                technician: form.technician,
                site: form.site,
                scheduledStart: form.scheduledStart,
                scheduledEnd: form.scheduledEnd,
            });
            setRows((prev) => [created, ...prev]);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to schedule work order');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Field services", subtitle: "Dispatch and work orders backed by MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "Schedule work order"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Work orders", value: rows.length }), _jsx(StatCard, { label: "Active", value: rows.filter((w) => ['en_route', 'on_site', 'scheduled'].includes(w.status)).length }), _jsx(StatCard, { label: "On site", value: rows.filter((w) => w.status === 'on_site').length }), _jsx(StatCard, { label: "Completed", value: rows.filter((w) => w.status === 'completed').length })] }), _jsxs("div", { className: "grid-3", style: { marginBottom: '1rem' }, children: [technicians.map((tech) => {
                        const assigned = rows.filter((w) => w.technician === tech && w.status !== 'completed' && w.status !== 'cancelled');
                        return (_jsxs("div", { className: "panel", children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: tech }), _jsx(StatusBadge, { value: assigned.length ? 'in_service' : 'active' })] }), _jsx("ul", { className: "list-plain", children: assigned.length === 0 ? (_jsx("li", { className: "muted", children: "No open assignments" })) : (assigned.map((w) => (_jsxs("li", { children: [_jsxs("div", { children: [_jsx("div", { className: "mono", children: w.workOrderNo }), _jsx("div", { children: w.site })] }), _jsx(StatusBadge, { value: w.status })] }, w.id)))) })] }, tech));
                    }), _jsxs("div", { className: "panel", children: [_jsx("div", { className: "panel-header", children: _jsx("h2", { children: "Dispatch board" }) }), _jsx("div", { className: "timeline", children: filtered
                                    .filter((w) => w.status !== 'completed')
                                    .slice(0, 4)
                                    .map((w) => (_jsxs("div", { className: "timeline-item", children: [_jsx("div", { className: "dot" }), _jsxs("div", { children: [_jsxs("strong", { children: [w.workOrderNo, " \u00B7 ", w.customerName] }), _jsxs("div", { className: "muted", children: [formatDateTime(w.scheduledStart), " \u2014 ", w.technician] })] })] }, w.id))) })] })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search work orders" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "scheduled", children: "Scheduled" }), _jsx("option", { value: "en_route", children: "En route" }), _jsx("option", { value: "on_site", children: "On site" }), _jsx("option", { value: "completed", children: "Completed" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Work order" }), _jsx("th", { children: "Request" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Technician" }), _jsx("th", { children: "Site" }), _jsx("th", { children: "Window" }), _jsx("th", { children: "Priority" }), _jsx("th", { children: "Status" }), _jsx("th", {})] }) }), _jsx("tbody", { children: filtered.map((w) => (_jsxs("tr", { children: [_jsx("td", { className: "mono", children: w.workOrderNo }), _jsx("td", { className: "mono", children: w.requestNo }), _jsx("td", { children: w.customerName }), _jsx("td", { children: w.technician }), _jsx("td", { children: w.site }), _jsxs("td", { children: [formatDateTime(w.scheduledStart), " \u2192 ", formatDateTime(w.scheduledEnd)] }), _jsx("td", { children: _jsx(StatusBadge, { value: w.priority }) }), _jsx("td", { children: _jsx(StatusBadge, { value: w.status }) }), _jsx("td", { children: w.status !== 'completed' && w.status !== 'cancelled' ? (_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => void advanceStatus(w.id), children: "Advance" })) : null })] }, w.id))) })] }) })] }), _jsx(Modal, { title: "Schedule work order", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void createWorkOrder(), children: "Schedule" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Service request" }), _jsx("select", { value: form.requestNo, onChange: (e) => setForm({ ...form, requestNo: e.target.value }), children: requests.map((r) => (_jsxs("option", { value: r.requestNo, children: [r.requestNo, " \u2014 ", r.subject] }, r.id))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Technician" }), _jsx("select", { value: form.technician, onChange: (e) => setForm({ ...form, technician: e.target.value }), children: technicians.map((t) => (_jsx("option", { children: t }, t))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Site" }), _jsx("input", { value: form.site, onChange: (e) => setForm({ ...form, site: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Start" }), _jsx("input", { type: "datetime-local", value: form.scheduledStart, onChange: (e) => setForm({ ...form, scheduledStart: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "End" }), _jsx("input", { type: "datetime-local", value: form.scheduledEnd, onChange: (e) => setForm({ ...form, scheduledEnd: e.target.value }) })] })] }) })] }));
}
