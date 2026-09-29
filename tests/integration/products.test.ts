import { describe, it, expect, beforeAll } from 'vitest'
import { mockNextHeaders, withSession } from '../setup/mockSession'

mockNextHeaders()

import { POST as postProduct } from '@/app/api/products/route'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { resetEmulator, seedBranch, seedStaff } from '../setup/fixtures'

function productRequest(body: unknown) {
  return new Request('http://localhost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('POST /api/products — branch + initial quantity attribution', () => {
  let branchId: string
  let inventoryManagerCookie: string

  beforeAll(async () => {
    await resetEmulator()
    branchId = (await seedBranch('Product Creation Branch')).id
    inventoryManagerCookie = (
      await seedStaff({ role: 'inventory_manager', branchId, email: 'inv-mgr-products@test.local' })
    ).sessionCookie
  })

  function baseProduct(overrides: Record<string, unknown> = {}) {
    return {
      name: 'Test Widget',
      sku: `WIDGET-${Math.random().toString(36).slice(2)}`,
      category: 'Widgets',
      unitCost: 500,
      price: 1000,
      reorderThreshold: 5,
      ...overrides,
    }
  }

  it('creates a productStock row and a restock stockMovements entry when quantity > 0', async () => {
    const res = await withSession(inventoryManagerCookie, () =>
      postProduct(productRequest(baseProduct({ branchId, quantity: 20 })))
    )
    expect(res.status).toBe(201)
    const body = await res.json()

    const stockDoc = await getAdminFirestore().collection('productStock').doc(`${branchId}_${body.id}`).get()
    expect(stockDoc.exists).toBe(true)
    expect(stockDoc.data()!.quantity).toBe(20)
    expect(stockDoc.data()!.branchId).toBe(branchId)

    const movements = await getAdminFirestore().collection('stockMovements').where('productId', '==', body.id).get()
    expect(movements.docs).toHaveLength(1)
    expect(movements.docs[0].data().type).toBe('restock')
    expect(movements.docs[0].data().quantityDelta).toBe(20)
    expect(movements.docs[0].data().resultingQuantity).toBe(20)
  })

  it('still creates the productStock row at quantity 0, but writes no ledger entry (a 0 delta is not a real movement)', async () => {
    const res = await withSession(inventoryManagerCookie, () =>
      postProduct(productRequest(baseProduct({ branchId, quantity: 0 })))
    )
    expect(res.status).toBe(201)
    const body = await res.json()

    const stockDoc = await getAdminFirestore().collection('productStock').doc(`${branchId}_${body.id}`).get()
    expect(stockDoc.exists).toBe(true)
    expect(stockDoc.data()!.quantity).toBe(0)

    const movements = await getAdminFirestore().collection('stockMovements').where('productId', '==', body.id).get()
    expect(movements.empty).toBe(true)
  })

  it('rejects a branchId that does not reference an existing branch, and creates no product at all', async () => {
    const sku = baseProduct().sku
    const res = await withSession(inventoryManagerCookie, () =>
      postProduct(productRequest(baseProduct({ sku, branchId: 'does-not-exist', quantity: 5 })))
    )
    expect(res.status).toBe(400)

    const productsSnap = await getAdminFirestore().collection('products').where('sku', '==', sku).get()
    expect(productsSnap.empty).toBe(true)
  })

  it('rejects a missing branchId', async () => {
    const res = await withSession(inventoryManagerCookie, () =>
      postProduct(productRequest(baseProduct({ quantity: 5 })))
    )
    expect(res.status).toBe(400)
  })

  it('rejects a negative or non-integer quantity', async () => {
    for (const badQuantity of [-1, 1.5, 'ten']) {
      const res = await withSession(inventoryManagerCookie, () =>
        postProduct(productRequest(baseProduct({ branchId, quantity: badQuantity })))
      )
      expect(res.status).toBe(400)
    }
  })
})
