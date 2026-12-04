const API_BASE = import.meta.env.VITE_API_URL || '/api';
async function request(path, options) {
    const response = await fetch(`${API_BASE}${path}`, {
        headers: {
            'Content-Type': 'application/json',
            ...(options?.headers ?? {}),
        },
        ...options,
    });
    if (!response.ok) {
        let message = `Request failed (${response.status})`;
        try {
            const body = await response.json();
            if (body?.error)
                message = body.error;
        }
        catch {
            // ignore
        }
        throw new Error(message);
    }
    if (response.status === 204)
        return undefined;
    return response.json();
}
export const api = {
    health: () => request('/health'),
    dashboard: () => request('/dashboard'),
    getCustomers: () => request('/customers'),
    createCustomer: (body) => request('/customers', { method: 'POST', body: JSON.stringify(body) }),
    getProducts: () => request('/products'),
    createProduct: (body) => request('/products', { method: 'POST', body: JSON.stringify(body) }),
    getOrders: () => request('/orders'),
    getOrderLines: (orderId) => request(`/orders/${orderId}/lines`),
    createOrder: (body) => request('/orders', { method: 'POST', body: JSON.stringify(body) }),
    getInvoices: () => request('/invoices'),
    createInvoice: (body) => request('/invoices', { method: 'POST', body: JSON.stringify(body) }),
    payInvoice: (id) => request(`/invoices/${id}/pay`, { method: 'PATCH' }),
    getAssets: () => request('/assets'),
    createAsset: (body) => request('/assets', { method: 'POST', body: JSON.stringify(body) }),
    getContracts: () => request('/contracts'),
    createContract: (body) => request('/contracts', { method: 'POST', body: JSON.stringify(body) }),
    getServiceRequests: () => request('/service-requests'),
    createServiceRequest: (body) => request('/service-requests', {
        method: 'POST',
        body: JSON.stringify(body),
    }),
    getWorkOrders: () => request('/work-orders'),
    createWorkOrder: (body) => request('/work-orders', { method: 'POST', body: JSON.stringify(body) }),
    advanceWorkOrder: (id) => request(`/work-orders/${id}/advance`, { method: 'PATCH' }),
    getTechnicians: () => request('/technicians'),
};
