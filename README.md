# ForgeERP

ForgeERP is a React and Express ERP prototype backed by MySQL. It includes inventory, purchasing, order fulfillment, invoicing, CRM, field service, assets, and service contracts.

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

- Inventory adjustments and receipts are recorded as stock movements with warehouse balances.
- Purchase orders can receive stock into a selected warehouse.
- Sales orders contain product lines, reserve available stock on confirmation, and reduce inventory on shipment.
- Shipped orders can be converted to invoices.
- Invoices accept partial payments with method and reference records.
- Accounts are protected by sign-in and role checks for ERP administration, order management, procurement, inventory, finance, and service roles.

## ERP responsibilities

User roles act as ERP responsibilities: each gets a focused navigation menu, direct page access is checked in the client, and API permissions are enforced by the server.

| Responsibility | Main navigation | Authority |
| --- | --- | --- |
| ERP Administrator | All modules, Users & access | Full access and account administration |
| Order Management | Dashboard, Customers, Orders, Contracts | Maintain customer accounts and process sales orders |
| Procurement | Dashboard, Purchasing, Inventory | Maintain vendors and purchase orders; view stock |
| Inventory Control | Dashboard, Inventory, Purchasing | Maintain products and stock; receive purchase orders |
| Finance & Receivables | Dashboard, Customers, Orders, Invoices | Read customer and order records; manage invoice payments |
| Service Manager | Dashboard, Field Services, Service Requests, Assets, Contracts, Customers, Inventory | Dispatch service work and maintain service records |
| Field Technician | Dashboard, Field Services, Assets, Contracts, Inventory | View assigned work and record progress and parts used |

This project is still a prototype. Before production use, add accounting ledger posting, tax and currency configuration, full multi-line receiving/shipping UI, audit exports, backup/restore procedures, secure cookie sessions, and end-to-end workflow review.
