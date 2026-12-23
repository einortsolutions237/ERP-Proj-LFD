import { getDb } from './neon'
import { migrationSyncFailures } from './schema'

export async function mirrorToNeon(params: {
  collection: string
  recordId: string
  op: 'insert' | 'update' | 'delete'
  write: (db: ReturnType<typeof getDb>) => Promise<void>
  db?: ReturnType<typeof getDb>
}): Promise<void> {
  try {
    const db = params.db ?? getDb()
    await params.write(db)
  } catch (err) {
    // Prefer the driver-level cause (e.g. "ECONNREFUSED ...") over the
    // outer error's own message — Drizzle/pg wrap query failures with a
    // message that echoes the query's bound parameters, which can be real
    // business data (e.g. a setting's value, a supplier's phone number).
    const errorMessage =
      err instanceof Error
        ? err.cause instanceof Error
          ? err.cause.message
          : err.message
        : String(err)
    try {
      // Re-resolve db here rather than reusing a variable from the outer
      // try: if getDb() itself threw (no DATABASE_URL configured), there is
      // no db to log through, and this call simply throws again, caught
      // below by the same fallback as any other failed-to-log case.
      const db = params.db ?? getDb()
      await db.insert(migrationSyncFailures).values({
        collection: params.collection,
        recordId: params.recordId,
        op: params.op,
        errorMessage,
        createdAt: new Date(),
      })
    } catch (loggingErr) {
      console.error('mirrorToNeon: failed to log sync failure', { originalError: err, loggingErr })
    }
  }
}
