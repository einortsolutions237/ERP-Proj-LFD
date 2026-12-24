import { pgTable, text, numeric, integer, boolean, timestamp } from 'drizzle-orm/pg-core'

export const services = pgTable('services', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  price: numeric('price', { precision: 14, scale: 2 }).notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  description: text('description'),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
