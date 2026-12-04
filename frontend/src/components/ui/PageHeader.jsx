import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
export function PageHeader({ title, subtitle, actions }) {
    return (_jsxs("div", { className: "page-header", children: [_jsxs("div", { children: [_jsx("h1", { children: title }), _jsx("p", { children: subtitle })] }), actions ? _jsx("div", { className: "header-actions", children: actions }) : null] }));
}
