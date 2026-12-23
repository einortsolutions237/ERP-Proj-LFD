import { pgTable, text, jsonb, timestamp } from 'drizzle-orm/pg-core'

export interface SupplierContact {
  phone: string | null
  email: string | null
  address: string | null
}

export const suppliers = pgTable('suppliers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  contact: jsonb('contact').$type<SupplierContact>().notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
