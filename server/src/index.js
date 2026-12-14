import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import { ping } from './db.js'
import { router } from './routes.js'
import { registerPublicInvoiceRoutes } from './invoicing/professionalRoutes.js'
import { startArReminderScheduler } from './invoicing/arReminders.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

const app = express()
const port = Number(process.env.API_PORT || 4000)

const allowedOrigins = (process.env.CLIENT_ORIGINS || 'http://127.0.0.1:5173,http://localhost:5173').split(',').map((origin) => origin.trim())
const isDevelopmentOrigin = (origin) => {
  if (process.env.NODE_ENV === 'production') return false

  try {
    const url = new URL(origin)
    const localHost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)
      || /^192\.168\.\d{1,3}\.\d{1,3}$/.test(url.hostname)
    const viteDevPort = Number(url.port || 80)
    return localHost && viteDevPort >= 5173 && viteDevPort <= 5179
  } catch {
    return false
  }
}

app.use(cors({ origin: (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin) || isDevelopmentOrigin(origin)) {
    return callback(null, true)
  }
  return callback(new Error('Origin is not allowed'))
} }))
app.use(express.json())

app.get('/', (_req, res) => {
  res.json({ name: 'SPARKSUITE API', database: 'mysql' })
})

registerPublicInvoiceRoutes(app)
app.use('/api', router)

app.use((err, _req, res, _next) => {
  if (!err.status || err.status >= 500) console.error(err)
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    code: err.code,
  })
})

async function start() {
  try {
    const info = await ping()
    console.log(
      `MySQL connected → ${info.user}@${info.host}:${info.port}/${info.database}`,
    )
  } catch (err) {
    console.error('Unable to connect to MySQL:', err.message)
    console.error(
      'Check MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, and MYSQL_DATABASE in .env. For an existing app database, run npm run db:migrate from the project root.',
    )
    process.exit(1)
  }

  startArReminderScheduler()
  app.listen(port, '127.0.0.1', () => {
    console.log(`SPARKSUITE API listening on http://127.0.0.1:${port}`)
  })
}

start()
