import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export function StatCard({ label, value, meta }) {
    return (_jsxs("div", { className: "stat-card", children: [_jsx("div", { className: "label", children: label }), _jsx("div", { className: "value", children: value }), meta ? _jsx("div", { className: "meta", children: meta }) : null] }));
}
