import { pgTable, text, timestamp, serial } from 'drizzle-orm/pg-core'

export const migrationSyncFailures = pgTable('migration_sync_failures', {
  id: serial('id').primaryKey(),
  collection: text('collection').notNull(),
  recordId: text('record_id').notNull(),
  op: text('op').notNull(), // 'insert' | 'update' | 'delete'
  errorMessage: text('error_message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
})
