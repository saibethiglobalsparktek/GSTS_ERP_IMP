import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

async function runSqlFile(connection, filePath) {
  const sql = fs.readFileSync(filePath, 'utf8')
  // Split on semicolons that end statements; keep it simple for our controlled scripts
  const statements = sql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith('--'))

  for (const statement of statements) {
    await connection.query(statement)
  }
}

async function main() {
  const host = process.env.MYSQL_HOST || '127.0.0.1'
  const port = Number(process.env.MYSQL_PORT || 3306)
  const user = process.env.MYSQL_USER || 'root'
  const password = process.env.MYSQL_PASSWORD || ''

  console.log(`Connecting to MySQL at ${host}:${port} as ${user}...`)

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
  })

  const schemaPath = path.resolve(__dirname, '../../database/schema.mysql.sql')
  const seedPath = path.resolve(__dirname, '../../database/seed.mysql.sql')

  console.log('Applying schema...')
  await connection.query(fs.readFileSync(schemaPath, 'utf8'))
  console.log('Loading seed data...')
  await connection.query(fs.readFileSync(seedPath, 'utf8'))

  await connection.end()
  console.log('Database forge_erp is ready.')
}

main().catch((err) => {
  console.error('Database init failed:', err.message)
  process.exit(1)
})
