import { pgTable, text, numeric, boolean, timestamp } from 'drizzle-orm/pg-core'
import { suppliers } from './suppliers'

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  sku: text('sku').notNull().unique(),
  category: text('category').notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
  price: numeric('price', { precision: 14, scale: 2 }).notNull(),
  supplierId: text('supplier_id').references(() => suppliers.id),
  reorderThreshold: numeric('reorder_threshold', { precision: 14, scale: 2 }).notNull(),
  active: boolean('active').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
