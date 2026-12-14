# SPARKSUITE

SPARKSUITE is a React and Express ERP application backed by MySQL. It includes inventory, purchasing, order fulfillment, invoicing, CRM, field service, assets, and service contracts.

For a full plain-English guide to modules, workflows, architecture, and the database ER diagram, see the [`docs/`](./docs/README.md) folder.

## Configure

Copy `.env.example` to `.env`, then set the MySQL host, database, user, and password. Set `AUTH_SECRET` to a private random value of at least 32 characters. You can generate one with:

```cmd
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Keep `.env` private and do not commit it. The checked-in `.env.example` contains placeholders only.

## Database setup

For a **new or disposable database**, `npm run db:init` creates the schema and demo data. It drops and recreates the application's tables, so do not use it on data you need to keep.

For an **existing app database**, apply additive migrations without reseeding or dropping tables:

```cmd
npm run db:migrate
```

The initializer uses `MYSQL_DATABASE` to choose the database for both schema and seed data. The database user needs permission to create/alter tables and the database.

## Start the app

From the project root, run these in separate terminals:

```cmd
npm run server
```

```cmd
npm run dev
```

Open the Vite URL, usually `http://127.0.0.1:5173`. On first visit, create the administrator password. The seeded administrator account is selected automatically. Use **Users & access** to add role-based accounts.

## Current workflows

- CRM users can capture and update sales leads, search and filter the lead list, track follow-up dates and statuses, assign or reassign leads to active sales executives, and review assignment and activity history. Dashboard CRM cards summarize leads, customers, and pending follow-ups.
- Inventory adjustments and receipts are recorded as stock movements with warehouse balances.
- Inventory submits purchase orders for review; an administrator approves or rejects with a recorded reason, and only approved orders can receive stock into the selected warehouse.
- Finance records supplier invoices against received purchase-order lines; the server performs a three-way match against the approved PO unit cost and remaining received quantity before allowing payment.
- Supplier invoices support partial payments and retain payment method and reference details; the Accounts Payable work area shows overdue balances.
- Sales orders reserve available stock on confirmation, record multiple partial shipments, and allow multiple invoices for shipped quantities.
- Invoices inherit the customer's payment terms, accept partial payments with method and reference records, and update customer lifetime value.
- Accounts Receivable provides five aging buckets, customer and sales-executive reports, collection ownership, promise-to-pay notes, follow-up tasks, and customer email history.
- Email payment reminders can be opted in with configurable days-before/days-after schedules; reminders stop after full payment and require SMTP configuration.
- Credit exposure is checked before order confirmation. Administrators can approve documented sales override requests; finance can configure blocking.
- Resolved service requests require administrator billing approval before invoicing. Active service contracts support named billing milestones.
- `SALES_TAX_RATE_PERCENT` configures the prototype's single sales tax rate (defaults to 8%). Production tax needs jurisdiction, product, and exemption rules.
- Accounts are protected by sign-in and role checks for ERP administration, order management, procurement, inventory, finance, and service roles.

## ERP responsibilities

User roles act as ERP responsibilities: each gets a focused navigation menu, direct page access is checked in the client, and API permissions are enforced by the server.

| Responsibility | Main navigation | Authority |
| --- | --- | --- |
| ERP Administrator | All modules, Users & access | Full access and account administration |
| Order Management | Dashboard, Customers, Orders, Contracts | Maintain customer accounts and process sales orders |
| Procurement (legacy) | Dashboard, Purchasing, Inventory | Existing accounts can view purchase records; new accounts should use Inventory Control |
| Inventory Control | Dashboard, Inventory, Purchasing | Maintain vendors, products and stock; create purchase orders and receive goods |
| Finance & Receivables | Dashboard, Customers, Orders, Invoices, Accounts Receivable, Accounts Payable | Manage customer collections, receivable billing, service/contract invoices, and supplier invoices and payments |
| Service Manager (legacy) | Existing accounts only | Read service records; new accounts should use Field Service |
| Field Service | Dashboard, Service Requests, Field Services, Assets, Contracts, Inventory | Create requests, dispatch technicians, manage installed assets and contracts, and record field work |

This project is still a prototype. Before production use, add accounting ledger posting, supplier tax/freight/discount handling, currency configuration, SMS/WhatsApp reminder providers, picking documents, returns/RMA, delivery proof, audit exports, backup/restore procedures, secure cookie sessions, and end-to-end workflow review.
