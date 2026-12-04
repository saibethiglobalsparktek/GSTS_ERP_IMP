# ForgeERP

ForgeERP is a React ERP application with an Express API and MySQL database for inventory, order management, invoicing, and service CRM.

## Stack

- **UI:** React 19 + JavaScript + Vite + React Router
- **API:** Express + `mysql2` connection pool (`backend/`)
- **Database:** MySQL 8 (`backend/database/schema.mysql.sql`)

## Project structure

```text
frontend/
  public/
  src/
    components/
    pages/
    services/
    utils/
backend/
  database/
  scripts/
  src/
    config/
    controllers/
    middleware/
    models/
    routes/
    services/
    utils/
```

The repository root contains shared environment configuration and local development files.

## Setup

### 1. Configure environment

Copy `.env.example` to `.env` in the repository root and set your MySQL credentials:

```
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=
MYSQL_DATABASE=forge_erp
API_PORT=4000
VITE_API_URL=/api
```

Set `MYSQL_PASSWORD` if your MySQL root user has one.

### 2. Install dependencies

Install frontend dependencies from the frontend folder:

```bash
cd frontend
npm install
```

Install backend dependencies from the backend folder:

```bash
cd backend
npm install
```

### 3. Start MySQL

If you use the local data directory created for this project:

```powershell
.\backend\scripts\start-mysql.ps1
```

Or start your own MySQL 8 service and point `.env` at it.

### 4. Create schema + seed

```bash
cd backend
npm run db:init
```

### 5. Run the applications

Run each app in a separate terminal:

```bash
cd backend
npm run dev
```

```bash
cd frontend
npm run dev
```

- UI: http://127.0.0.1:5173  
- API: http://127.0.0.1:4000/api/health  

Vite proxies `/api` to the Express server. `VITE_API_URL` defaults to `/api`.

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
