# Application Architecture

## Simple picture

```mermaid
flowchart LR
  User[User in browser] --> Frontend[React + Vite frontend]
  Frontend --> API[Express API on /api]
  API --> DB[(MySQL database)]
  Frontend --> Auth[Session token in browser storage]
  Auth --> API
```

## Layers

### 1. Frontend (what the user sees)

- Built with **React** and **TypeScript**
- Started with **Vite**
- Uses **React Router** for pages
- Talks to the API through `src/api/client.ts`
- Checks roles in the browser so each user sees the right menu and pages

Main folders:

- `src/pages` — screens such as Inventory, Orders, Invoices
- `src/components` — shared UI pieces such as sidebar and modals
- `src/auth` — login and role rules
- `src/api` — API request helpers

### 2. Backend API (business rules)

- Built with **Express**
- Main route file: `server/src/routes.js`
- Auth and role checks: `server/src/auth.js`
- Database row mapping: `server/src/mappers.js`

The API is where important rules live, for example:

- only active customers can receive sales orders
- confirming an order reserves stock
- shipping an order reduces stock
- payments update invoice balances
- work orders consume parts from inventory

### 3. Database (permanent storage)

- Database engine: **MySQL**
- Schema file: `database/schema.mysql.sql`
- Seed demo data: `database/seed.mysql.sql`
- Extra changes: `database/migrations/`

## How a typical action works

Example: user clicks **Confirm and reserve** on a sales order.

```mermaid
sequenceDiagram
  participant U as User
  participant UI as React page
  participant API as Express API
  participant DB as MySQL

  U->>UI: Click Confirm and reserve
  UI->>API: PATCH /api/orders/:id/confirm
  API->>API: Check login and role
  API->>DB: Lock order, customer, stock rows
  API->>DB: Reserve quantity in inventory
  API->>DB: Update order status to confirmed
  DB-->>API: Success
  API-->>UI: Updated order JSON
  UI-->>U: Show confirmed status
```

## Environment configuration

Important values come from `.env`:

- MySQL host, database, user, password
- `AUTH_SECRET` for login tokens
- `API_PORT` for the backend
- `VITE_API_URL` for the frontend API location
- `SALES_TAX_RATE_PERCENT` for invoice tax

## Architecture style

This is a **modular monolith**:

- one frontend app
- one API service
- one MySQL database
- multiple ERP modules inside the same system

That is normal for a prototype and for many mid-size ERP systems.
