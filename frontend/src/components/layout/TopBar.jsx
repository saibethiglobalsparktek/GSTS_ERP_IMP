import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bell, Search } from 'lucide-react';
export function TopBar() {
    return (_jsxs("header", { className: "topbar", children: [_jsxs("div", { className: "topbar-search", children: [_jsx(Search, { size: 16 }), _jsx("input", { placeholder: "Search customers, orders, assets\u2026", "aria-label": "Search" })] }), _jsxs("div", { className: "topbar-actions", children: [_jsxs("button", { className: "btn btn-secondary", type: "button", "aria-label": "Notifications", children: [_jsx(Bell, { size: 16 }), "Alerts"] }), _jsx("div", { className: "avatar", title: "Alex Morgan", children: "AM" })] })] }));
}
