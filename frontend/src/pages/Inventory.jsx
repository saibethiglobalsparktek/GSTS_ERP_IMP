import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Modal } from '../components/ui/Modal';
import { api } from '../services/apiClient';
import { formatCurrencyPrecise } from '../utils/format';
export function Inventory() {
    const [items, setItems] = useState([]);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        sku: '',
        name: '',
        category: 'Controllers',
        listPrice: '',
        unitCost: '',
        qtyOnHand: '',
        reorderPoint: '',
        warehouse: 'WH-WEST',
    });
    async function load() {
        try {
            setError(null);
            setItems(await api.getProducts());
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load inventory');
        }
    }
    useEffect(() => {
        void load();
    }, []);
    const filtered = useMemo(() => {
        return items.filter((p) => {
            const q = query.toLowerCase();
            const matchesQuery = !q ||
                p.sku.toLowerCase().includes(q) ||
                p.name.toLowerCase().includes(q) ||
                p.category.toLowerCase().includes(q);
            const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
            return matchesQuery && matchesStatus;
        });
    }, [items, query, statusFilter]);
    const lowCount = items.filter((p) => p.status !== 'in_stock' && p.productType === 'stock').length;
    const value = items.reduce((sum, p) => sum + p.unitCost * p.qtyOnHand, 0);
    async function addProduct() {
        try {
            const created = await api.createProduct({
                sku: form.sku,
                name: form.name,
                category: form.category,
                listPrice: Number(form.listPrice || 0),
                unitCost: Number(form.unitCost || 0),
                qtyOnHand: Number(form.qtyOnHand || 0),
                reorderPoint: Number(form.reorderPoint || 0),
                warehouse: form.warehouse,
            });
            setItems((prev) => [created, ...prev]);
            setOpen(false);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create product');
        }
    }
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Inventory", subtitle: "Stock positions from MySQL \u2014 reorder points and warehouse balances.", actions: _jsxs("button", { className: "btn btn-primary", type: "button", onClick: () => setOpen(true), children: [_jsx(Plus, { size: 16 }), "Add product"] }) }), error ? _jsx("p", { style: { color: 'var(--danger)' }, children: error }) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "SKUs", value: items.length }), _jsx(StatCard, { label: "Attention items", value: lowCount, meta: "Low or out of stock" }), _jsx(StatCard, { label: "On-hand value", value: formatCurrencyPrecise(value) }), _jsx(StatCard, { label: "Warehouses", value: 2, meta: "WH-WEST \u00B7 WH-CENTRAL" })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "field", children: [_jsx(Search, { size: 15 }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Search SKU or name" })] }), _jsx("label", { className: "field", children: _jsxs("select", { value: statusFilter, onChange: (e) => setStatusFilter(e.target.value), children: [_jsx("option", { value: "all", children: "All statuses" }), _jsx("option", { value: "in_stock", children: "In stock" }), _jsx("option", { value: "low_stock", children: "Low stock" }), _jsx("option", { value: "out_of_stock", children: "Out of stock" })] }) })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "SKU" }), _jsx("th", { children: "Product" }), _jsx("th", { children: "Category" }), _jsx("th", { children: "Type" }), _jsx("th", { children: "On hand" }), _jsx("th", { children: "Reserved" }), _jsx("th", { children: "Available" }), _jsx("th", { children: "Reorder" }), _jsx("th", { children: "List price" }), _jsx("th", { children: "Warehouse" }), _jsx("th", { children: "Status" })] }) }), _jsx("tbody", { children: filtered.map((p) => (_jsxs("tr", { children: [_jsx("td", { className: "mono", children: p.sku }), _jsx("td", { children: p.name }), _jsx("td", { children: p.category }), _jsx("td", { children: p.productType }), _jsx("td", { children: p.qtyOnHand }), _jsx("td", { children: p.qtyReserved }), _jsx("td", { children: p.qtyAvailable }), _jsx("td", { children: p.reorderPoint }), _jsx("td", { children: formatCurrencyPrecise(p.listPrice) }), _jsx("td", { className: "mono", children: p.warehouse }), _jsx("td", { children: _jsx(StatusBadge, { value: p.status }) })] }, p.id))) })] }) })] }), _jsx(Modal, { title: "Add product", open: open, onClose: () => setOpen(false), footer: _jsxs(_Fragment, { children: [_jsx("button", { className: "btn btn-secondary", type: "button", onClick: () => setOpen(false), children: "Cancel" }), _jsx("button", { className: "btn btn-primary", type: "button", onClick: () => void addProduct(), children: "Save product" })] }), children: _jsxs("div", { className: "form-grid", children: [_jsxs("div", { className: "form-row", children: [_jsx("label", { children: "SKU" }), _jsx("input", { value: form.sku, onChange: (e) => setForm({ ...form, sku: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Name" }), _jsx("input", { value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Category" }), _jsxs("select", { value: form.category, onChange: (e) => setForm({ ...form, category: e.target.value }), children: [_jsx("option", { children: "Controllers" }), _jsx("option", { children: "Sensors" }), _jsx("option", { children: "Spare Parts" }), _jsx("option", { children: "Services" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Warehouse" }), _jsxs("select", { value: form.warehouse, onChange: (e) => setForm({ ...form, warehouse: e.target.value }), children: [_jsx("option", { children: "WH-WEST" }), _jsx("option", { children: "WH-CENTRAL" })] })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Unit cost" }), _jsx("input", { type: "number", value: form.unitCost, onChange: (e) => setForm({ ...form, unitCost: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "List price" }), _jsx("input", { type: "number", value: form.listPrice, onChange: (e) => setForm({ ...form, listPrice: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Qty on hand" }), _jsx("input", { type: "number", value: form.qtyOnHand, onChange: (e) => setForm({ ...form, qtyOnHand: e.target.value }) })] }), _jsxs("div", { className: "form-row", children: [_jsx("label", { children: "Reorder point" }), _jsx("input", { type: "number", value: form.reorderPoint, onChange: (e) => setForm({ ...form, reorderPoint: e.target.value }) })] })] }) })] }));
}
