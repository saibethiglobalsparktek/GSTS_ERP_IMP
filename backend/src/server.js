import './config/env.js'
import { app } from './app.js'
import { ping } from './config/database.js'

const port = Number(process.env.API_PORT || 4000)

async function start() {
  try {
    const info = await ping()
    console.log(
      `MySQL connected → ${info.user}@${info.host}:${info.port}/${info.database}`,
    )
  } catch (err) {
    console.error('Unable to connect to MySQL:', err.message)
    console.error(
      'Check .env (MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD) and run: npm run db:init',
    )
    process.exit(1)
  }

  app.listen(port, '127.0.0.1', () => {
    console.log(`ForgeERP API listening on http://127.0.0.1:${port}`)
  })
}

start()
