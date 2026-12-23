import { Pool } from 'pg'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import * as schema from './schema'

let pool: Pool | undefined
let db: NodePgDatabase<typeof schema> | undefined

export function getDb(): NodePgDatabase<typeof schema> {
  if (db) return db
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is not set')
  }
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // A dual-write mirror call must never hang a user-facing request —
    // these bound every phase of a query (connect, then execute) so an
    // unreachable or non-responding Neon host fails fast instead of
    // waiting on pg's default of no timeout at all.
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
    statement_timeout: 5000,
  })
  // node-postgres emits 'error' on the pool when an idle client is dropped
  // by the server (Neon's scale-to-zero makes this a real, not theoretical,
  // case) — unhandled, that event is fatal to the whole Node process.
  pool.on('error', (err) => console.error('Neon connection pool error', err))
  db = drizzle(pool, { schema })
  return db
}
