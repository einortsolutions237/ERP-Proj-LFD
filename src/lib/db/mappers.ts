import type { Branch } from '@/lib/types/branch'
import type { Supplier } from '@/lib/types/supplier'
import type { Product } from '@/lib/types/product'
import type { Service } from '@/lib/types/service'
import type { SystemSetting } from '@/lib/types/settings'
import type { branches, suppliers, products, services, settings } from './schema'

export function toNumericString(value: number): string {
  return String(value)
}

export function mapBranchToRow(id: string, data: Branch): typeof branches.$inferInsert {
  return {
    id,
    name: data.name,
    address: data.address,
    phone: data.phone,
    active: data.active,
    createdAt: data.createdAt.toDate(),
    updatedAt: data.updatedAt.toDate(),
  }
}

export function mapSupplierToRow(id: string, data: Supplier): typeof suppliers.$inferInsert {
  return {
    id,
    name: data.name,
    contact: data.contact,
    notes: data.notes,
    createdAt: data.createdAt.toDate(),
    updatedAt: data.updatedAt.toDate(),
  }
}

export function mapProductToRow(id: string, data: Product): typeof products.$inferInsert {
  return {
    id,
    name: data.name,
    sku: data.sku,
    category: data.category,
    unitCost: toNumericString(data.unitCost),
    price: toNumericString(data.price),
    supplierId: data.supplierId,
    reorderThreshold: toNumericString(data.reorderThreshold),
    active: data.active,
    createdAt: data.createdAt.toDate(),
    updatedAt: data.updatedAt.toDate(),
  }
}

export function mapServiceToRow(id: string, data: Service): typeof services.$inferInsert {
  return {
    id,
    name: data.name,
    category: data.category,
    price: toNumericString(data.price),
    durationMinutes: data.durationMinutes,
    description: data.description,
    active: data.active,
    createdAt: data.createdAt.toDate(),
    updatedAt: data.updatedAt.toDate(),
  }
}

export function mapSettingToRow(data: SystemSetting): typeof settings.$inferInsert {
  return {
    key: data.key,
    value: data.value,
    branchId: data.branchId,
    updatedAt: data.updatedAt.toDate(),
    updatedBy: data.updatedBy,
  }
}
