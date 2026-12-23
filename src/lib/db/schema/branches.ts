import { pgTable, text, boolean, timestamp } from 'drizzle-orm/pg-core'

export const branches = pgTable('branches', {
  id: text('id').primaryKey(), // reuses the Firestore doc ID verbatim
  name: text('name').notNull(),
  address: text('address').notNull(),
  phone: text('phone'),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
