import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export function Modal({ title, open, onClose, children, footer }) {
    if (!open)
        return null;
    return (_jsx("div", { className: "modal-backdrop", onClick: onClose, role: "presentation", children: _jsxs("div", { className: "modal", role: "dialog", "aria-modal": "true", "aria-label": title, onClick: (e) => e.stopPropagation(), children: [_jsxs("header", { children: [_jsx("strong", { children: title }), _jsx("button", { className: "btn btn-secondary", type: "button", onClick: onClose, children: "Close" })] }), _jsx("div", { className: "body", children: children }), footer ? _jsx("footer", { children: footer }) : null] }) }));
}
