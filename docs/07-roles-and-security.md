# Roles and Security

## How login works

1. On first setup, the application asks for an administrator password.
2. After that, users sign in with email and password.
3. The API returns a token.
4. The browser stores the token in `sessionStorage`.
5. Every API call sends that token.
6. The API checks the token and the user role before allowing an action.

## Roles in this ERP

| Role | Simple meaning | Main pages |
| --- | --- | --- |
| ERP Administrator | Full access and user setup | All modules, Users & access |
| Order Management (`sales`) | Customer and sales order work | Dashboard, Customers, Orders, Contracts, Leads, Activities, Opportunities |
| Procurement (legacy) | Existing buying and vendor accounts | Dashboard, Purchasing, Inventory; new accounts should use Inventory Control |
| Inventory Control | Stock, purchasing and receiving | Dashboard, Inventory, Purchasing; create purchase orders and receive goods |
| Finance & Receivables | Customer billing and supplier payments | Dashboard, Customers, Orders, Invoices, Accounts Payable |
| Service Manager (legacy) | Existing service manager accounts | Read service records; new accounts should use Field Service |
| Field Service (`field_tech`) | Service requests, dispatch, installed assets, and contracts | Field Services, Service Requests, Assets, Contracts, Inventory |

## Security rules already in place

- Passwords are hashed before storage.
- Role checks happen in both the frontend and the backend.
- Purchase order creators cannot approve their own PO.
- Inventory Control can create purchase orders; only an administrator can approve or reject them.
- Field Service can create, activate, and cancel service contracts; the administrator has full access.
- Field Service can create service requests and schedule work orders for active Field Service technicians.
- Field technicians can only advance work assigned to them.
- Expired or invalid sessions are rejected by the API.

## Practical advice for demos

- Use the administrator account to show the full system.
- Then switch to a role account to show how menus and actions change.
- Always explain that frontend menu hiding is not enough by itself; the API also enforces permissions.
