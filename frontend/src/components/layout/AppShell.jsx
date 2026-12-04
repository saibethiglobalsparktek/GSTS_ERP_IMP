import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
export function AppShell() {
    return (_jsxs("div", { className: "app-shell", children: [_jsx(Sidebar, {}), _jsxs("div", { className: "main", children: [_jsx(TopBar, {}), _jsx("main", { className: "content", children: _jsx(Outlet, {}) })] })] }));
}
