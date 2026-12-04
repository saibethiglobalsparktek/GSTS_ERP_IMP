import mysql from 'mysql2/promise'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'forge_erp',
  waitForConnections: true,
  connectionLimit: 10,
  namedPlaceholders: true,
  dateStrings: true,
}

export const pool = mysql.createPool(config)

export async function query(sql, params) {
  const [rows] = await pool.execute(sql, params)
  return rows
}

export async function withConnection(fn) {
  const connection = await pool.getConnection()
  try {
    return await fn(connection)
  } finally {
    connection.release()
  }
}

export async function ping() {
  const connection = await pool.getConnection()
  try {
    await connection.ping()
    return {
      ok: true,
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
    }
  } finally {
    connection.release()
  }
}

export { config as dbConfig }
