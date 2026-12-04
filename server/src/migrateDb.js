import { applyMigrations } from './migrations.js'

async function main() {
  await applyMigrations()
  console.log('Database migrations are current.')
}

main().catch((error) => {
  console.error('Database migration failed:', error.message)
  process.exit(1)
})
