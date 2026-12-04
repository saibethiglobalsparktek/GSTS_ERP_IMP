import { query } from '../config/database.js'

export function checkDatabase() {
  return query('SELECT 1 AS ok')
}
