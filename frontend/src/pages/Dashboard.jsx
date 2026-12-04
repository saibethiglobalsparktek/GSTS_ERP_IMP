import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { api } from '../services/apiClient';
import { formatCurrency, formatDateTime } from '../utils/format';
const emptyStats = {
    openOrders: 0,
    lowStockItems: 0,
    overdueInvoices: 0,
    openServiceRequests: 0,
    activeContracts: 0,
    todaysWorkOrders: 0,
    revenueMTD: 0,
    inventoryValue: 0,
};
export function Dashboard() {
    const [stats, setStats] = useState(emptyStats);
    const [workOrders, setWorkOrders] = useState([]);
    const [requests, setRequests] = useState([]);
    const [invoices, setInvoices] = useState([]);
    const [error, setError] = useState(null);
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const [dashboard, wos, srs, invs] = await Promise.all([
                    api.dashboard(),
                    api.getWorkOrders(),
                    api.getServiceRequests(),
                    api.getInvoices(),
                ]);
                if (cancelled)
                    return;
                setStats(dashboard);
                setWorkOrders(wos);
                setRequests(srs);
                setInvoices(invs);
            }
            catch (err) {
                if (!cancelled)
                    setError(err instanceof Error ? err.message : 'Failed to load dashboard');
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);
    const todaysJobs = workOrders.filter((w) => w.status !== 'completed' && w.status !== 'cancelled');
    const attention = requests
        .filter((s) => ['open', 'assigned', 'in_progress'].includes(s.status))
        .slice(0, 3);
    const agingInvoices = invoices.filter((i) => i.status === 'overdue' || i.status === 'partial');
    return (_jsxs("div", { children: [_jsx(PageHeader, { title: "Operations dashboard", subtitle: "Live view across inventory, orders, billing, and field service (MySQL)." }), error ? (_jsxs("div", { className: "panel", style: { padding: '1rem', marginBottom: '1rem', color: 'var(--danger)' }, children: [error, ". Start the API with ", _jsx("code", { children: "npm run server" }), " after initializing MySQL."] })) : null, _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Open orders", value: stats.openOrders, meta: "Awaiting fulfillment" }), _jsx(StatCard, { label: "Low / out of stock", value: stats.lowStockItems, meta: "Needs replenishment" }), _jsx(StatCard, { label: "Overdue invoices", value: stats.overdueInvoices, meta: "Collections focus" }), _jsx(StatCard, { label: "Open service requests", value: stats.openServiceRequests, meta: "CRM / field queue" })] }), _jsxs("div", { className: "stats-grid", children: [_jsx(StatCard, { label: "Active contracts", value: stats.activeContracts, meta: "Installed-base coverage" }), _jsx(StatCard, { label: "Active work orders", value: stats.todaysWorkOrders, meta: "Field technicians" }), _jsx(StatCard, { label: "Revenue MTD", value: formatCurrency(stats.revenueMTD), meta: "Invoiced this month" }), _jsx(StatCard, { label: "Inventory value", value: formatCurrency(stats.inventoryValue), meta: "On-hand at cost" })] }), _jsxs("div", { className: "grid-2", children: [_jsxs("section", { className: "panel", children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: "Field service" }), _jsx(Link, { to: "/field-services", className: "btn btn-secondary", children: "View all" })] }), _jsx("ul", { className: "list-plain", children: todaysJobs.map((job) => (_jsxs("li", { children: [_jsxs("div", { children: [_jsx("div", { className: "mono", children: job.workOrderNo }), _jsx("div", { children: job.customerName }), _jsxs("div", { className: "muted", children: [job.site, " \u00B7 ", job.technician] })] }), _jsxs("div", { style: { textAlign: 'right' }, children: [_jsx(StatusBadge, { value: job.status }), _jsx("div", { className: "muted", style: { marginTop: 6 }, children: formatDateTime(job.scheduledStart) })] })] }, job.id))) })] }), _jsxs("section", { className: "panel", children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: "Service queue" }), _jsx(Link, { to: "/service-requests", className: "btn btn-secondary", children: "Manage" })] }), _jsx("ul", { className: "list-plain", children: attention.map((sr) => (_jsxs("li", { children: [_jsxs("div", { children: [_jsx("div", { className: "mono", children: sr.requestNo }), _jsx("div", { children: sr.subject }), _jsx("div", { className: "muted", children: sr.customerName })] }), _jsxs("div", { style: { textAlign: 'right', display: 'grid', gap: 6, justifyItems: 'end' }, children: [_jsx(StatusBadge, { value: sr.priority }), _jsx(StatusBadge, { value: sr.status })] })] }, sr.id))) })] })] }), _jsxs("section", { className: "panel", style: { marginTop: '1rem' }, children: [_jsxs("div", { className: "panel-header", children: [_jsx("h2", { children: "Collections spotlight" }), _jsx(Link, { to: "/invoices", className: "btn btn-secondary", children: "Invoices" })] }), _jsx("div", { className: "table-wrap", children: _jsxs("table", { className: "data", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Invoice" }), _jsx("th", { children: "Customer" }), _jsx("th", { children: "Status" }), _jsx("th", { children: "Due" }), _jsx("th", { children: "Balance" })] }) }), _jsx("tbody", { children: agingInvoices.map((inv) => (_jsxs("tr", { children: [_jsx("td", { className: "mono", children: inv.invoiceNo }), _jsx("td", { children: inv.customerName }), _jsx("td", { children: _jsx(StatusBadge, { value: inv.status }) }), _jsx("td", { children: inv.dueDate }), _jsx("td", { children: formatCurrency(inv.balanceDue) })] }, inv.id))) })] }) })] })] }));
}
