# ForgeERP

Custom React ERP with a **MySQL** backend for inventory, order management, invoicing, and service CRM.

## Stack

- **UI:** React 19 + TypeScript + Vite + React Router
- **API:** Express + `mysql2` connection pool (`server/`)
- **Database:** MySQL 8 (`database/schema.mysql.sql`)

## Setup

### 1. Configure MySQL

Edit `.env` (from `.env.example`):

```
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=
MYSQL_DATABASE=forge_erp
API_PORT=4000
```

Set `MYSQL_PASSWORD` if your MySQL root user has one.

### 2. Install dependencies

```bash
npm install
npm install --prefix server
```

### 3. Start MySQL

If you use the local data directory created for this project:

```powershell
.\scripts\start-mysql.ps1
```

Or start your own MySQL 8 service and point `.env` at it.

### 4. Create schema + seed

```bash
npm run db:init
```

### 5. Run API + UI

```bash
npm run server
npm run dev
```

- UI: http://127.0.0.1:5173  
- API: http://127.0.0.1:4000/api/health  

Vite proxies `/api` to the Express server.

## Modules

| Area | Route | Persistence |
| --- | --- | --- |
| Dashboard | `/` | Aggregates from MySQL |
| Inventory | `/inventory` | `products` |
| Orders | `/orders` | `sales_orders` / lines |
| Invoices | `/invoices` | `invoices` |
| Customers | `/customers` | `customers` |
| Field Services | `/field-services` | `field_service_work_orders` |
| Service Requests | `/service-requests` | `service_requests` |
| Assets | `/assets` | `assets` |
| Contracts | `/contracts` | `service_contracts` |

Creates and updates from the UI write through the API into MySQL.
