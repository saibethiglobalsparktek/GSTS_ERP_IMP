import { applyMigrations } from './migrations.js'
import { pool } from './db.js'

async function main() {
  try {
    await applyMigrations()
    console.log('Database migrations are current.')
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Database migration failed:', error.message)
  process.exitCode = 1
})
