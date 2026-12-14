import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { withConnection } from './db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export async function applyMigrations(connectionOverride = null) {
  const run = async (connection) => {
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(100) PRIMARY KEY,
      applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    )`)
    const folder = path.resolve(__dirname, '../../database/migrations')
    const files = fs.readdirSync(folder).filter((file) => file.endsWith('.sql')).sort()
    for (const file of files) {
      const [applied] = await connection.execute('SELECT version FROM schema_migrations WHERE version=:version', { version: file })
      if (applied.length) continue
      const sql = fs.readFileSync(path.join(folder, file), 'utf8')
      if (file === '002_auth.sql') {
        const [columns] = await connection.execute(
          `SELECT COLUMN_NAME FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='password_hash'`,
        )
        if (!columns.length) await connection.query(sql)
      } else {
        const statements = sql.split(/;\s*(?:\r?\n|$)/).map((statement) => statement.trim()).filter(Boolean)
        for (const statement of statements) {
          try {
            await connection.query(statement)
          } catch (error) {
            // Allow re-runnable additive migrations (duplicate column/key/table).
            if (![1050, 1060, 1061].includes(Number(error.errno))) throw error
            console.log(`Skipped already-applied statement in ${file}: ${error.message}`)
          }
        }
      }
      await connection.execute('INSERT INTO schema_migrations (version) VALUES (:version)', { version: file })
      console.log(`Applied database migration ${file}`)
    }
  }
  if (connectionOverride) return run(connectionOverride)
  return withConnection(run)
}
