import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { NavLink } from 'react-router-dom';
import { Boxes, ClipboardList, FileText, Handshake, HardDrive, LayoutDashboard, PackageSearch, Users, Wrench, } from 'lucide-react';
const sections = [
    {
        label: 'Overview',
        items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }],
    },
    {
        label: 'Operations',
        items: [
            { to: '/inventory', label: 'Inventory', icon: Boxes },
            { to: '/orders', label: 'Orders', icon: ClipboardList },
            { to: '/invoices', label: 'Invoices', icon: FileText },
        ],
    },
    {
        label: 'CRM & Service',
        items: [
            { to: '/customers', label: 'Customers', icon: Users },
            { to: '/field-services', label: 'Field Services', icon: Wrench },
            { to: '/service-requests', label: 'Service Requests', icon: PackageSearch },
            { to: '/assets', label: 'Assets / Installed Base', icon: HardDrive },
            { to: '/contracts', label: 'Service Contracts', icon: Handshake },
        ],
    },
];
export function Sidebar() {
    return (_jsxs("aside", { className: "sidebar", children: [_jsxs("div", { className: "brand", children: [_jsx("div", { className: "brand-mark", children: "F" }), _jsxs("div", { className: "brand-text", children: [_jsx("strong", { children: "ForgeERP" }), _jsx("span", { children: "Operations Platform" })] })] }), sections.map((section) => (_jsxs("nav", { className: "nav-section", "aria-label": section.label, children: [_jsx("div", { className: "nav-label", children: section.label }), section.items.map(({ to, label, icon: Icon, end }) => (_jsxs(NavLink, { to: to, end: end, className: ({ isActive }) => `nav-link${isActive ? ' active' : ''}`, children: [_jsx(Icon, { size: 18 }), _jsx("span", { children: label })] }, to)))] }, section.label))), _jsxs("div", { className: "sidebar-footer", children: ["Org: Forge Industrial Systems", _jsx("br", {}), "Environment: Demo"] })] }));
}
