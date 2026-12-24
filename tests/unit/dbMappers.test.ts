import { describe, it, expect } from 'vitest'
import { mapBranchToRow, mapSupplierToRow, mapProductToRow, mapServiceToRow, mapSettingToRow } from '@/lib/db/mappers'

describe('mapBranchToRow', () => {
  it('converts a Firestore Timestamp-bearing doc into a Neon insert row', () => {
    const createdAt = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const updatedAt = { toDate: () => new Date('2026-01-02T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapBranchToRow('branch-1', {
      id: 'branch-1', name: 'Main', address: '123 St', phone: null, active: true, createdAt, updatedAt,
    })
    expect(row).toEqual({
      id: 'branch-1', name: 'Main', address: '123 St', phone: null, active: true,
      createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
    })
  })
})

describe('mapSupplierToRow', () => {
  it('passes the contact object through as-is', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapSupplierToRow('sup-1', {
      id: 'sup-1', name: 'Acme', contact: { phone: '123', email: null, address: null }, notes: null,
      createdAt: ts, updatedAt: ts,
    })
    expect(row.contact).toEqual({ phone: '123', email: null, address: null })
  })
})

describe('mapProductToRow', () => {
  it('converts numeric fields to strings for the numeric() column type', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapProductToRow('prod-1', {
      id: 'prod-1', name: 'Widget', sku: 'W-1', category: 'Widgets', unitCost: 5, price: 10,
      supplierId: null, reorderThreshold: 2, active: true, createdAt: ts, updatedAt: ts,
    })
    expect(row.unitCost).toBe('5')
    expect(row.price).toBe('10')
    expect(row.reorderThreshold).toBe('2')
  })
})

describe('mapServiceToRow', () => {
  it('maps durationMinutes straight through as an integer', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapServiceToRow('svc-1', {
      id: 'svc-1', name: 'Consult', category: 'Medical', price: 20, durationMinutes: 30,
      description: null, active: true, createdAt: ts, updatedAt: ts,
    })
    expect(row.durationMinutes).toBe(30)
  })
})

describe('mapSettingToRow', () => {
  it('uses key as the row identity, matching the Firestore doc-ID-is-the-key shape', () => {
    const ts = { toDate: () => new Date('2026-01-01T00:00:00Z') } as FirebaseFirestore.Timestamp
    const row = mapSettingToRow({ key: 'tax.rate', value: 0, branchId: null, updatedAt: ts, updatedBy: 'uid-1' })
    expect(row.key).toBe('tax.rate')
    expect(row.value).toBe(0)
  })
})
