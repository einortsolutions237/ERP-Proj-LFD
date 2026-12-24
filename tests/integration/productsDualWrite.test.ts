import { describe, it, expect, beforeAll, vi } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

const setCalls: Record<string, unknown>[] = []
const stubNeonDb = {
  insert: () => ({ values: () => Promise.resolve() }),
  update: () => ({
    set: (values: Record<string, unknown>) => {
      setCalls.push(values)
      return { where: () => Promise.resolve() }
    },
  }),
  delete: () => ({ where: () => Promise.resolve() }),
}

vi.mock('@/lib/db/dualWrite', () => ({
  mirrorToNeon: vi.fn((params: { write: (db: unknown) => Promise<void> }) => params.write(stubNeonDb)),
}))

import { POST as postProduct } from '@/app/api/products/route'
import { PATCH as patchProduct, DELETE as deleteProduct } from '@/app/api/products/[id]/route'
import { mirrorToNeon } from '@/lib/db/dualWrite'
import { resetEmulator, seedStaff, seedBranch } from '../setup/fixtures'

function req(method: string, body?: unknown) {
  return new Request('http://localhost', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

describe('products dual-write', () => {
  let branchId: string
  let inventoryManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Products DW Branch')).id
    inventoryManagerCookie = (
      await seedStaff({ role: 'inventory_manager', branchId, email: 'inv-mgr-products-dw@test.local' })
    ).sessionCookie
  })

  function baseProduct(overrides: Record<string, unknown> = {}) {
    return {
      name: 'DW Widget',
      sku: `DW-WIDGET-${Math.random().toString(36).slice(2)}`,
      category: 'Widgets',
      unitCost: 500,
      price: 1000,
      reorderThreshold: 5,
      branchId,
      quantity: 0,
      ...overrides,
    }
  }

  it('calls mirrorToNeon with op "insert" after a successful create', async () => {
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(inventoryManagerCookie, () => postProduct(req('POST', baseProduct())))
    expect(res.status).toBe(201)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'products', op: 'insert' }))
  })

  it('calls mirrorToNeon with op "update" after a successful edit', async () => {
    const created = await (await withSession(inventoryManagerCookie, () => postProduct(req('POST', baseProduct())))).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(inventoryManagerCookie, () =>
      patchProduct(req('PATCH', { price: 20 }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'products', recordId: created.id, op: 'update' }))
  })

  it('only sets the fields present in the PATCH body, converted to numeric()-column strings (Review Focus: partial edits)', async () => {
    const created = await (await withSession(inventoryManagerCookie, () => postProduct(req('POST', baseProduct())))).json()
    setCalls.length = 0
    const res = await withSession(inventoryManagerCookie, () =>
      patchProduct(req('PATCH', { price: 15 }), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(setCalls).toHaveLength(1)
    expect(setCalls[0]).toMatchObject({ price: '15' })
    expect(setCalls[0]).not.toHaveProperty('name')
    expect(setCalls[0]).not.toHaveProperty('sku')
    expect(setCalls[0]).not.toHaveProperty('category')
    expect(setCalls[0]).not.toHaveProperty('unitCost')
    expect(setCalls[0]).not.toHaveProperty('supplierId')
    expect(setCalls[0]).not.toHaveProperty('reorderThreshold')
  })

  it('calls mirrorToNeon with op "delete" after a successful delete', async () => {
    const created = await (await withSession(inventoryManagerCookie, () => postProduct(req('POST', baseProduct())))).json()
    vi.mocked(mirrorToNeon).mockClear()
    const res = await withSession(inventoryManagerCookie, () =>
      deleteProduct(req('DELETE'), { params: Promise.resolve({ id: created.id }) })
    )
    expect(res.status).toBe(200)
    expect(mirrorToNeon).toHaveBeenCalledWith(expect.objectContaining({ collection: 'products', recordId: created.id, op: 'delete' }))
  })

  it('still returns 201 when mirrorToNeon rejects (never surfaces a Neon failure to the caller)', async () => {
    vi.mocked(mirrorToNeon).mockImplementationOnce(() => Promise.reject(new Error('should never happen, but even if it did')))
    const res = await withSession(inventoryManagerCookie, () => postProduct(req('POST', baseProduct())))
    expect(res.status).toBe(201)
  })
})
