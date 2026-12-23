import { getDb } from './neon'
import { migrationSyncFailures } from './schema'

export async function mirrorToNeon(params: {
  collection: string
  recordId: string
  op: 'insert' | 'update' | 'delete'
  write: (db: ReturnType<typeof getDb>) => Promise<void>
  db?: ReturnType<typeof getDb>
}): Promise<void> {
  const db = params.db ?? getDb()
  try {
    await params.write(db)
  } catch (err) {
    try {
      await db.insert(migrationSyncFailures).values({
        collection: params.collection,
        recordId: params.recordId,
        op: params.op,
        errorMessage: err instanceof Error ? err.message : String(err),
        createdAt: new Date(),
      })
    } catch (loggingErr) {
      console.error('mirrorToNeon: failed to log sync failure', { originalError: err, loggingErr })
    }
  }
}
