import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatDate } from '../utils/format';
export function Assets() {
    const [rows, setRows] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [health, setHealth] = useState('all');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        customerId: '',
        name: '',
        productName: 'X200 PLC Controller',
        serialNumber: '',
        location: '',
    });
    useEffect(() => {
        ;
        (async () => {
            try {
                const [assetRows, customerRows] = await Promise.all([api.getAssets(), api.getCustomers()]);
                setRows(assetRows);
                setCustomers(customerRows);
                setForm((f) => ({ ...f, customerId: customerRows[0]?.id ?? '' }));
            }
            catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load assets');
            }
        })();
    }, []);
    const filtered = useMemo(() => {
        return rows.filter((a) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                a.assetTag.toLowerCase().includes(q) ||
                a.name.toLowerCase().includes(q) ||
                a.customerName.toLowerCase().includes(q) ||
                a.serialNumber.toLowerCase().includes(q);
            const matchesHealth = health === 'all' || a.healthStatus === health;
            return matchesQuery && matchesHealth;
        });
    }, [rows, query, health]);
    async function addAsset() {
        try {
            const created = await api.createAsset(form);
            setRows((prev) => [created, ...prev]);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to register asset');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Assets & installed base", subtitle: "Serialized equipment tracked in MySQL.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "Register asset"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Installed assets", value: rows.length }), _jsx(StatCard, { label: "Healthy", value: rows.filter((a) => a.healthStatus === 'healthy').length }), _jsx(StatCard, { label: "Warning", value: rows.filter((a) => a.healthStatus === 'warning').length }), _jsx(StatCard, { label: "Critical / repair", value: rows.filter((a) => a.healthStatus === 'critical' || a.status === 'under_repair').length })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search asset tag, serial, customer" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: health, onChange: (e) => setHealth(e.target.value), children: [_jsx("option", { value: "all", children: "All health" }), _jsx("option", { value: "healthy", children: "Healthy" }), _jsx("option", { value: "warning", children: "Warning" }), _jsx("option", { value: "critical", children: "Critical" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Asset tag" }), _jsx("th", { children: "Name" }), _jsx("th", { children: "Serial" }), _jsx("th", { children: "Product" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Location" }), _jsx("th", { children: "Installed" }), _jsx("th", { children: "Warranty end" }), _jsx("th", { children: "Contract" }), _jsx("th", { children: "Status" }), _jsx("th", { children: "Health" })] }) }), _jsx("tbody", { children: filtered.map((a) => (_jsxs("tr", { children: [_jsx("td", { className: "mono", children: a.assetTag }), _jsx("td", { children: a.name }), _jsx("td", { className: "mono", children: a.serialNumber }), _jsx("td", { children: a.productName }), _jsx("td", { children: a.customerName }), _jsx("td", { children: a.location }), _jsx("td", { children: formatDate(a.installDate) }), _jsx("td", { children: formatDate(a.warrantyEnd) }), _jsx("td", { className: "mono", children: a.contractNo ?? '—' }), _jsx("td", { children: _jsx(StatusBadge, { value: a.status }) }), _jsx("td", { children: _jsx(StatusBadge, { value: a.healthStatus }) })] }, a.id))) })] }) })] }), _jsx(Modal, { title: "Register installed asset", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void addAsset(), children: "Save asset" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Customer" }), _jsx("select", { value: form.customerId, onChange: (e) => setForm({ ...form, customerId: e.target.value }), children: customers.map((c) => (_jsx("option", { value: c.id, children: c.name }, c.id))) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Product" }), _jsxs("select", { value: form.productName, onChange: (e) => setForm({ ...form, productName: e.target.value }), children: [_jsx("option", { children: "X200 PLC Controller" }), _jsx("option", { children: "H500 Edge Gateway" }), _jsx("option", { children: "P90 Pressure Transmitter" }), _jsx("option", { children: "T40 Temperature Sensor" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Asset name" }), _jsx("input", { value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Serial number" }), _jsx("input", { value: form.serialNumber, onChange: (e) => setForm({ ...form, serialNumber: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Location" }), _jsx("input", { value: form.location, onChange: (e) => setForm({ ...form, location: e.target.value }) })] })] }) })] }));
}
